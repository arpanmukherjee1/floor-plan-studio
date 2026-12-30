import { dist, rotate } from '../../geometry/vec';
import { pointInPolygon } from '../../geometry/roomFaces';
import { boundsOf } from '../../site/geometry/polygon';
import { wallAngle, wallLength } from '../../geometry/walls';
import type { Vec2 } from '../../types/model';
import type { Storey } from '../house';

/**
 * Finds ways along the walls for pipes and cables, seen from above: only straight lines square to the building, close to a
 * wall where possible, with few bends. Everything routed with one Router shares its ways, so branches leave a common main.
 */

export interface Tree {
  /** Parent of each node; the first node is the source. */
  nodes: { at: Vec2; parent: number }[];
}

interface Grid {
  us: number[];
  vs: number[];
  /** Cost of the step to the next node along u and along v; Infinity = not there. */
  stepU: Float64Array;
  stepV: Float64Array;
}

const MARGIN = 1e-3;

export class Router {
  private angle: number;
  private walls: { a: Vec2; b: Vec2; t: number }[];
  private lines: { us: number[]; vs: number[] } = { us: [], vs: [] };
  private outlines: Vec2[][];

  /** `lane` = distance from the wall face, so that systems run side by side. */
  constructor(storey: Storey, private lane: number) {
    const longest = storey.floor.walls.reduce<(typeof storey.floor.walls)[0] | null>((m, w) => (!m || wallLength(w) > wallLength(m) ? w : m), null);
    this.angle = longest ? wallAngle(longest) : 0;
    const turn = (p: Vec2) => rotate(p, -this.angle);
    this.walls = storey.floor.walls.map((w) => ({ a: turn(w.start), b: turn(w.end), t: w.thickness }));
    this.outlines = storey.outlines.map((o) => o.map(turn));
    for (const w of this.walls) {
      const off = w.t / 2 + lane;
      if (Math.abs(w.a.y - w.b.y) < 0.02) this.lines.vs.push(w.a.y - off, w.a.y + off);
      if (Math.abs(w.a.x - w.b.x) < 0.02) this.lines.us.push(w.a.x - off, w.a.x + off);
    }
  }

  /** Connects the targets to the source, nearest first. Returns the tree and the node of every target. */
  tree(source: Vec2, targets: Vec2[]): { tree: Tree; ends: number[] } {
    const turn = (p: Vec2) => rotate(p, -this.angle);
    const s = turn(source);
    const ts = targets.map(turn);
    const grid = this.grid([s, ...ts]);
    const { us, vs, stepU, stepV } = grid;
    const nu = us.length;
    const index = (p: Vec2) => near(us, p.x) + near(vs, p.y) * nu;
    const nodes: Tree['nodes'] = [{ at: source, parent: -1 }];
    const inTree = new Map<number, number>([[index(s), 0]]);
    const ends = targets.map(() => -1);
    const todo = new Map<number, number[]>();
    ts.forEach((t, i) => {
      const k = index(t);
      todo.set(k, [...(todo.get(k) ?? []), i]);
    });
    const total = nu * vs.length;
    const cost = new Float64Array(total);
    const from = new Int32Array(total);
    const flat = new Uint8Array(total); // direction the way arrived in: 1 = along u, 2 = along v
    const settle = (k: number, node: number) => {
      todo.get(k)?.forEach((i) => (ends[i] = node));
      todo.delete(k);
    };
    settle(index(s), 0);

    while (todo.size) {
      cost.fill(Infinity);
      from.fill(-1);
      flat.fill(0);
      const heap = new Heap();
      for (const k of inTree.keys()) {
        cost[k] = 0;
        heap.push(k, 0);
      }
      let hit = -1;
      for (;;) {
        const top = heap.pop();
        if (!top) break;
        const [k, c] = top;
        if (c > cost[k] + 1e-9) continue;
        if (todo.has(k)) {
          hit = k;
          break;
        }
        const u = k % nu;
        const v = (k - u) / nu;
        const go = (to: number, step: number, dir: number) => {
          const n = c + step + (flat[k] && flat[k] !== dir ? 0.25 : 0);
          if (n < cost[to] - 1e-9) {
            cost[to] = n;
            from[to] = k;
            flat[to] = dir;
            heap.push(to, n);
          }
        };
        if (u + 1 < nu) go(k + 1, stepU[k], 1);
        if (u) go(k - 1, stepU[k - 1], 1);
        if (v + 1 < vs.length) go(k + nu, stepV[k], 2);
        if (v) go(k - nu, stepV[k - nu], 2);
      }
      if (hit < 0) break;
      const path = [hit];
      while (from[path.at(-1)!] >= 0) path.push(from[path.at(-1)!]);
      path.reverse();
      let parent = inTree.get(path[0])!;
      for (const k of path.slice(1)) {
        const at = rotate({ x: us[k % nu], y: vs[Math.floor(k / nu)] }, this.angle);
        nodes.push({ at, parent });
        parent = nodes.length - 1;
        inTree.set(k, parent);
      }
      settle(hit, inTree.get(hit)!);
    }
    return { tree: { nodes }, ends };
  }

  private grid(points: Vec2[]): Grid {
    const b = boundsOf(points);
    const pad = 4;
    const within = (list: number[], lo: number, hi: number) => list.filter((x) => x > lo - pad && x < hi + pad);
    const us = unique([...within(this.lines.us, b.minX, b.maxX), ...points.map((p) => p.x)]);
    const vs = unique([...within(this.lines.vs, b.minY, b.maxY), ...points.map((p) => p.y)]);
    const nu = us.length;
    const stepU = new Float64Array(nu * vs.length).fill(Infinity);
    const stepV = new Float64Array(nu * vs.length).fill(Infinity);
    vs.forEach((y, j) =>
      us.forEach((x, i) => {
        if (i + 1 < nu) stepU[i + j * nu] = (us[i + 1] - x) * this.rate({ x: (x + us[i + 1]) / 2, y }, true) + 1e-4;
        if (j + 1 < vs.length) stepV[i + j * nu] = (vs[j + 1] - y) * this.rate({ x, y: (y + vs[j + 1]) / 2 }, false) + 1e-4;
      }),
    );
    return { us, vs, stepU, stepV };
  }

  /** Along a wall is cheapest, across a room dearer, outside the building a last resort. */
  private rate(p: Vec2, alongU: boolean): number {
    for (const w of this.walls) {
      const flat = Math.abs(w.a.y - w.b.y) < 0.02;
      if (flat !== alongU) continue;
      const [q, lo, hi, line, r] = flat ? [p.x, Math.min(w.a.x, w.b.x), Math.max(w.a.x, w.b.x), w.a.y, p.y] : [p.y, Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y), w.a.x, p.x];
      if (q > lo && q < hi && Math.abs(r - line) < w.t / 2 + this.lane + 0.06 && this.inside(p)) return 1;
    }
    return this.inside(p) ? 2.6 : 9;
  }

  private inside = (p: Vec2): boolean => !this.outlines.length || this.outlines.some((o) => pointInPolygon(p, o));
}

function unique(list: number[]): number[] {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.filter((x, i) => !i || x - sorted[i - 1] > MARGIN);
}

/** Index of the line nearest to x. */
function near(lines: number[], x: number): number {
  let best = 0;
  lines.forEach((l, i) => Math.abs(l - x) < Math.abs(lines[best] - x) && (best = i));
  return best;
}

class Heap {
  private items: [number, number][] = [];
  push(k: number, c: number): void {
    const a = this.items;
    a.push([k, c]);
    let i = a.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p][1] <= a[i][1]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] | undefined {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (!top || !last || !a.length) return top;
    a[0] = last;
    for (let i = 0; ; ) {
      const l = 2 * i + 1;
      const m = l + 1 < a.length && a[l + 1][1] < a[l][1] ? l + 1 : l;
      if (m >= a.length || a[m][1] >= a[i][1]) break;
      [a[m], a[i]] = [a[i], a[m]];
      i = m;
    }
    return top;
  }
}

/** The tree cut into straight-through pieces: from the source or a branch to the next branch or end. */
export interface Piece {
  nodes: number[];
}

export function pieces(tree: Tree, ends: number[]): Piece[] {
  const children = tree.nodes.map(() => [] as number[]);
  tree.nodes.forEach((n, i) => n.parent >= 0 && children[n.parent].push(i));
  const stop = new Set(ends);
  const out: Piece[] = [];
  const walk = (start: number) => {
    for (const c of children[start]) {
      const list = [start, c];
      let at = c;
      while (children[at].length === 1 && !stop.has(at)) list.push((at = children[at][0]));
      out.push({ nodes: list });
      walk(at);
    }
  };
  walk(0);
  return out;
}

/** Drops points on a straight line. */
export function straighten(path: Vec2[]): Vec2[] {
  return path.filter((p, i) => {
    if (!i || i === path.length - 1) return true;
    const [a, b] = [path[i - 1], path[i + 1]];
    return Math.abs((p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x)) > 1e-6 || dist(a, p) < 1e-6;
  });
}

/** Sum of `value` over everything downstream of each node. */
export function downstream(tree: Tree, value: number[]): number[] {
  const sum = [...value];
  for (let i = tree.nodes.length - 1; i > 0; i--) sum[tree.nodes[i].parent] += sum[i];
  return sum;
}

/** Metres along the tree from the source to each node. */
export function depths(tree: Tree): number[] {
  const d: number[] = [];
  tree.nodes.forEach((n, i) => (d[i] = n.parent < 0 ? 0 : d[n.parent] + dist(n.at, tree.nodes[n.parent].at)));
  return d;
}

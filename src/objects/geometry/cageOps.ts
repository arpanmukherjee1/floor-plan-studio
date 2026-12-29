import { edgeKey } from '../../geometry/subdivide';
import { compact, type EditCage } from './cage';

/**
 * Mesh editing operations. Each takes a cage in metres and returns a new one; the input is never
 * changed. Faces keep their index unless something is deleted, so face selections survive.
 */

export type CageMode = 'vertex' | 'edge' | 'face';

/** Selected elements: vertex indices, edge keys ("a_b") or face indices, as strings. */
export type CageSelection = ReadonlySet<string>;

const clone = (c: EditCage): EditCage => ({ positions: [...c.positions], faces: c.faces.map((f) => [...f]), creases: new Set(c.creases) });
const point = (c: EditCage, v: number) => c.positions.slice(v * 3, v * 3 + 3);
const addPoint = (c: EditCage, p: number[]) => c.positions.push(p[0], p[1], p[2]) / 3 - 1;
const lerp = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
const edgesOf = (f: number[]) => f.map((v, i) => [v, f[(i + 1) % f.length]] as const);

export function allEdges(c: EditCage): string[] {
  return [...new Set(c.faces.flatMap((f) => edgesOf(f).map(([a, b]) => edgeKey(a, b))))];
}

export function selectedVertices(c: EditCage, mode: CageMode, sel: CageSelection): number[] {
  const out = new Set<number>();
  for (const s of sel) {
    if (mode === 'vertex') out.add(Number(s));
    else if (mode === 'edge') s.split('_').forEach((v) => out.add(Number(v)));
    else c.faces[Number(s)]?.forEach((v) => out.add(v));
  }
  return [...out].filter((v) => v * 3 < c.positions.length);
}

export function centerOf(c: EditCage, vertices: number[]): number[] {
  const sum = [0, 0, 0];
  for (const v of vertices) point(c, v).forEach((x, i) => (sum[i] += x));
  return sum.map((x) => x / (vertices.length || 1));
}

export function faceNormal(c: EditCage, f: number[]): number[] {
  const n = [0, 0, 0];
  for (const [a, b] of edgesOf(f)) {
    const p = point(c, a), q = point(c, b);
    for (let i = 0; i < 3; i++) {
      const u = (i + 1) % 3, v = (i + 2) % 3;
      n[i] += (p[u] - q[u]) * (p[v] + q[v]);
    }
  }
  const l = Math.hypot(...n) || 1;
  return n.map((x) => x / l);
}

/** Apply a point map (gizmo move, rotate or scale) to some vertices. */
export function mapVertices(c: EditCage, vertices: number[], fn: (p: number[]) => number[]): EditCage {
  const out = clone(c);
  for (const v of vertices) fn(point(c, v)).forEach((x, i) => (out.positions[v * 3 + i] = x));
  return out;
}

/** Pull the selected region out along its average normal, building walls around its outline. */
export function extrudeFaces(c: EditCage, faces: number[], distance: number): EditCage {
  if (!faces.length) return c;
  const out = clone(c);
  const n = [0, 0, 0];
  for (const f of faces) faceNormal(c, c.faces[f]).forEach((x, i) => (n[i] += x));
  const l = Math.hypot(...n);
  const single = l < 1e-6; // opposite faces picked together: give each its own direction
  if (single) return faces.reduce((acc, f) => extrudeFaces(acc, [f], distance), c);
  const move = n.map((x) => (x / l) * distance);

  const count = new Map<string, number>();
  for (const f of faces) for (const [a, b] of edgesOf(c.faces[f])) count.set(edgeKey(a, b), (count.get(edgeKey(a, b)) ?? 0) + 1);
  const copy = new Map<number, number>();
  const moved = (v: number) => {
    if (!copy.has(v)) copy.set(v, addPoint(out, point(c, v).map((x, i) => x + move[i])));
    return copy.get(v)!;
  };
  for (const f of faces) {
    for (const [a, b] of edgesOf(c.faces[f])) if (count.get(edgeKey(a, b)) === 1) out.faces.push([a, b, moved(b), moved(a)]);
    out.faces[f] = c.faces[f].map(moved);
  }
  return compact(out);
}

/** Smaller copy inside each face, `amount` metres from its edges (at most 90 % of the way in). */
export function insetFaces(c: EditCage, faces: number[], amount: number, lift = 0): EditCage {
  const out = clone(c);
  for (const fi of faces) {
    const f = c.faces[fi];
    const mid = centerOf(c, f), n = faceNormal(c, f);
    const inner = f.map((v, i) => {
      const p = point(c, v), a = point(c, f[(i + f.length - 1) % f.length]), b = point(c, f[(i + 1) % f.length]);
      const ea = lerp(p, a, 1).map((x, k) => x - p[k]), eb = b.map((x, k) => x - p[k]);
      const la = Math.hypot(...ea) || 1, lb = Math.hypot(...eb) || 1;
      const cos = ea.reduce((s, x, k) => s + (x / la) * (eb[k] / lb), 0);
      const sin = Math.sqrt(Math.max(0.05, 1 - cos * cos));
      const q = p.map((x, k) => x + ((ea[k] / la + eb[k] / lb) * amount) / sin);
      const reach = Math.hypot(...mid.map((x, k) => x - p[k])) || 1;
      const step = Math.hypot(...q.map((x, k) => x - p[k]));
      const safe = step > reach * 0.9 ? lerp(p, mid, 0.9) : q;
      return addPoint(out, safe.map((x, k) => x + n[k] * lift));
    });
    f.forEach((v, i) => {
      const j = (i + 1) % f.length;
      out.faces.push([v, f[j], inner[j], inner[i]]);
    });
    out.faces[fi] = inner;
  }
  return out;
}

/** Raise faces while shrinking them: a chamfered edge around the face. */
export const bevelFaces = (c: EditCage, faces: number[], amount: number): EditCage => insetFaces(c, faces, amount, amount);

/**
 * Cut a new edge loop across the ring of quads that `edge` belongs to.
 * The cut ends where the ring closes, at an open border, or at a face that isn't a quad.
 */
export function loopCut(c: EditCage, edge: string, t = 0.5): { cage: EditCage; edges: string[] } {
  const users = new Map<string, number[]>();
  c.faces.forEach((f, fi) => edgesOf(f).forEach(([a, b]) => {
    const k = edgeKey(a, b);
    users.set(k, [...(users.get(k) ?? []), fi]);
  }));
  if (!users.has(edge)) return { cage: c, edges: [] };

  // Every cut edge gets a point at `t`, measured from the side the walk started on.
  const cut = new Map<string, [number, number]>();
  const [s, e] = edge.split('_').map(Number);
  cut.set(edge, [s, e]);
  const quads = new Set<number>();
  const queue = [edge];
  while (queue.length) {
    const key = queue.pop()!;
    const [from, to] = cut.get(key)!;
    for (const fi of users.get(key) ?? []) {
      const f = c.faces[fi];
      if (f.length !== 4 || quads.has(fi)) continue;
      const i = f.indexOf(from), forward = f[(i + 1) % 4] === to;
      const from2 = f[(i + (forward ? 3 : 1)) % 4], to2 = f[(i + 2) % 4];
      quads.add(fi);
      const k2 = edgeKey(from2, to2);
      if (cut.has(k2)) continue;
      cut.set(k2, [from2, to2]);
      queue.push(k2);
    }
  }
  if (!quads.size) return { cage: c, edges: [] };

  const out = clone(c);
  const mid = new Map<string, number>();
  for (const [k, [a, b]] of cut) {
    const m = addPoint(out, lerp(point(c, a), point(c, b), t));
    mid.set(k, m);
    if (out.creases.delete(k)) out.creases.add(edgeKey(a, m)).add(edgeKey(m, b));
  }
  const edges: string[] = [];
  c.faces.forEach((f, fi) => {
    const withMid = f.flatMap((v, i) => {
      const m = mid.get(edgeKey(v, f[(i + 1) % f.length]));
      return m === undefined ? [v] : [v, m];
    });
    if (!quads.has(fi)) {
      out.faces[fi] = withMid; // neighbours that end the loop just gain a corner
      return;
    }
    const cutsAt = withMid.flatMap((v, i) => (v * 3 >= c.positions.length ? [i] : []));
    if (cutsAt.length !== 2) {
      out.faces[fi] = withMid;
      return;
    }
    const [i, j] = cutsAt;
    out.faces[fi] = withMid.slice(i, j + 1);
    out.faces.push([...withMid.slice(j), ...withMid.slice(0, i + 1)]);
    edges.push(edgeKey(withMid[i], withMid[j]));
  });
  return { cage: out, edges };
}

/** Delete elements; vertices and edges take the faces that use them along. */
export function deleteElements(c: EditCage, mode: CageMode, sel: CageSelection): EditCage {
  const gone = (f: number[], fi: number) =>
    mode === 'face' ? sel.has(String(fi))
    : mode === 'vertex' ? f.some((v) => sel.has(String(v)))
    : edgesOf(f).some(([a, b]) => sel.has(edgeKey(a, b)));
  return compact({ ...c, faces: c.faces.filter((f, fi) => !gone(f, fi)) });
}

/** Close the hole a set of open border edges surrounds. */
export function fillHole(c: EditCage, edge: string): EditCage {
  const next = new Map<number, number>();
  const seen = new Map<string, number>();
  c.faces.forEach((f) => edgesOf(f).forEach(([a, b]) => seen.set(edgeKey(a, b), (seen.get(edgeKey(a, b)) ?? 0) + 1)));
  c.faces.forEach((f) => edgesOf(f).forEach(([a, b]) => seen.get(edgeKey(a, b)) === 1 && next.set(b, a)));
  const start = Number(edge.split('_')[0]);
  const loop: number[] = [];
  for (let v: number | undefined = start; v !== undefined && loop.length <= next.size; v = next.get(v)) {
    if (v === start && loop.length) return { ...clone(c), faces: [...c.faces.map((f) => [...f]), loop] };
    loop.push(v);
  }
  return c;
}

/** Sharpen edges, or soften them when all of them are already sharp. */
export function toggleCrease(c: EditCage, edges: string[]): EditCage {
  const out = clone(c);
  const on = !edges.every((k) => c.creases.has(k));
  for (const k of edges) if (on) out.creases.add(k); else out.creases.delete(k);
  return out;
}

/** Pull edges into the padding by `depth` and sharpen them: a sewn seam or channel. Negative = push out. */
export function sewSeam(c: EditCage, edges: string[], depth: number): EditCage {
  const normals = new Map<number, number[]>();
  for (const f of c.faces) {
    const n = faceNormal(c, f);
    for (const v of f) normals.set(v, (normals.get(v) ?? [0, 0, 0]).map((x, i) => x + n[i]));
  }
  const vertices = [...new Set(edges.flatMap((k) => k.split('_').map(Number)))];
  const out = clone(c);
  for (const v of vertices) {
    const n = normals.get(v)!, l = Math.hypot(...n) || 1;
    n.forEach((x, i) => (out.positions[v * 3 + i] -= (x / l) * depth));
  }
  for (const k of edges) out.creases.add(k);
  return out;
}

/** Edges implied by a selection of any kind (edges fully inside the selection). */
export function selectedEdges(c: EditCage, mode: CageMode, sel: CageSelection): string[] {
  if (mode === 'edge') return [...sel];
  const verts = new Set(selectedVertices(c, mode, sel));
  return allEdges(c).filter((k) => k.split('_').every((v) => verts.has(Number(v))));
}

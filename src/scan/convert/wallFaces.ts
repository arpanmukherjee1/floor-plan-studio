import type { Vec2 } from '../../types/model';
import { angleDelta, findPeaks, strongestAngle } from '../capture/planes';
import { dot, perp } from '../../geometry/vec';
import type { SurfaceSamples } from './surfaceSamples';

/**
 * Finds wall faces: flat vertical stretches seen from one side. The strip just under the ceiling is the best
 * evidence, because furniture, doors and windows rarely reach it.
 */

export interface WallFace {
  /** Points into the room the face was seen from. */
  normal: Vec2;
  /** Runs along the face, perp(normal). */
  along: Vec2;
  /** Distance of the face from the origin along `normal`. */
  d: number;
  /** Extent along `along`. */
  from: number;
  to: number;
  /** Seen right up to the ceiling strip, so not a cupboard. */
  tall: boolean;
  /** Height it was seen up to. */
  top: number;
}

const RAD = Math.PI / 180;
const COLUMN = 0.05; // m
const STRIP = 0.5; // m below the ceiling
const JOIN_GAP = 0.3; // m
const WINDOW_GAP = 3.5; // m

export function findWallFaces(samples: SurfaceSamples, ceiling: number | undefined): WallFace[] {
  const { count, position: P, normal: N, area } = samples;
  const vertical: number[] = [];
  const angle = new Float32Array(count);
  for (let i = 0; i < count; i++)
    if (Math.abs(N[i * 3 + 1]) < 0.4 && P[i * 3 + 1] > 0.1) {
      vertical.push(i);
      angle[i] = Math.atan2(N[i * 3 + 2], N[i * 3]);
    }

  const faces: WallFace[] = [];
  const claimed = new Uint8Array(count);
  const search = (pool: number[], direction: number, spread: number, least: number, isWallColumn: ColumnTest, tall: boolean) => {
    const normal = { x: Math.cos(direction), y: Math.sin(direction) };
    const along = perp(normal);
    const facing = pool.filter((i) => !claimed[i] && Math.abs(angleDelta(angle[i], direction)) < spread * RAD);
    const dist = (i: number) => P[i * 3] * normal.x + P[i * 3 + 2] * normal.y;
    let found = 0;
    for (const d of findPeaks(facing.map(dist), area, least, 0.1)) {
      const near = facing.filter((i) => Math.abs(dist(i) - d) < 0.06);
      for (const run of columnRuns(samples, near, along, isWallColumn)) {
        faces.push({ normal, along, d: median(run.members.map(dist)), from: run.from, to: run.to, tall, top: percentile(run.members.map((i) => P[i * 3 + 1]), 0.97) });
        found++;
        for (const i of vertical) { // the whole height, not just the strip that was searched
          const u = P[i * 3] * along.x + P[i * 3 + 2] * along.y;
          if (Math.abs(dist(i) - d) < 0.12 && Math.abs(angleDelta(angle[i], direction)) < spread * RAD && u > run.from - 0.1 && u < run.to + 0.1) claimed[i] = 1;
        }
      }
    }
    return found;
  };
  const everyDirection = (pool: number[], least: number, test: ColumnTest, tall: boolean) => {
    for (let k = 0; k < 4; k++) search(pool, (k * Math.PI) / 2, 25, least, test, tall);
    for (let round = 0; round < 8; round++) {
      const rest = pool.filter((i) => !claimed[i]);
      const s = strongestAngle(rest.map((i) => angle[i]), 360);
      if (s.count * area < Math.max(0.4, least * 2) || !search(rest, s.angle, 15, least * 2, test, tall)) break;
    }
  };

  if (ceiling !== undefined) {
    const strip = vertical.filter((i) => P[i * 3 + 1] > ceiling - STRIP - 0.05 && P[i * 3 + 1] < ceiling - 0.05);
    const enough = ((COLUMN * STRIP) / area) * 0.3;
    everyDirection(strip, 0.12, ({ n }) => n > enough, true);
  }
  // Walls nobody looked up at. Cupboards qualify too, so these need more proof.
  const low = faces.length;
  const seenTop = Math.min(ceiling ?? Infinity, percentile(vertical.map((i) => P[i * 3 + 1]), 0.98));
  const aboveCupboards = Math.max(1.4, seenTop - 0.25);
  everyDirection(vertical, 0.8, ({ bottom, top }) => (top - bottom > 1.1 && top > 1.4) || top > aboveCupboards, false);
  const tallLength = faces.slice(0, low).reduce((s, f) => s + f.to - f.from, 0);
  return faces.filter((f, i) => i < low || isPlausibleLowFace(f, faces, tallLength > 4 || f.top < seenTop - 0.2 ? 1.5 : 0.6));
}

interface Column {
  n: number;
  bottom: number;
  top: number;
}
type ColumnTest = (c: Column) => boolean;

/** Split samples lying on one plane into continuous stretches of wall. */
function columnRuns({ position: P }: SurfaceSamples, near: number[], along: Vec2, test: ColumnTest) {
  const columns = new Map<number, Column & { members: number[] }>();
  for (const i of near) {
    const k = Math.floor((P[i * 3] * along.x + P[i * 3 + 2] * along.y) / COLUMN);
    const y = P[i * 3 + 1];
    const c = columns.get(k);
    if (c) {
      c.n++;
      c.bottom = Math.min(c.bottom, y);
      c.top = Math.max(c.top, y);
      c.members.push(i);
    } else columns.set(k, { n: 1, bottom: y, top: y, members: [i] });
  }
  const keys = [...columns.keys()].filter((k) => test(columns.get(k)!)).sort((a, b) => a - b);
  // below a window there is wall too, only not high enough to prove itself
  const isSolid = (k: number) => (columns.get(k)?.n ?? 0) > 0 && columns.get(k)!.top - columns.get(k)!.bottom > 0.4;
  const solidBetween = (a: number, b: number) => {
    let n = 0;
    for (let k = a + 1; k < b; k++) if (isSolid(k)) n++;
    return n > (b - a - 1) * 0.7;
  };
  const runs: { from: number; to: number; members: number[] }[] = [];
  let last = -Infinity;
  for (const k of keys) {
    if (k - last > JOIN_GAP / COLUMN + 1 && !(k - last < WINDOW_GAP / COLUMN && solidBetween(last, k))) runs.push({ from: k * COLUMN, to: 0, members: [] });
    const run = runs[runs.length - 1];
    run.to = (k + 1) * COLUMN;
    run.members.push(...columns.get(k)!.members);
    last = k;
  }
  return runs.filter((r) => r.to - r.from >= 0.3);
}

/** Drop low faces that are probably furniture: short ones, and any with a wall right behind or against them. */
function isPlausibleLowFace(f: WallFace, all: WallFace[], least: number): boolean {
  const length = f.to - f.from;
  // doors and cupboards cut a wall into pieces, so count everything on its line
  const onLine = all.filter((o) => dot(o.normal, f.normal) > 0.999 && Math.abs(o.d - f.d) < 0.05).reduce((s, o) => s + o.to - o.from, 0);
  if (onLine < least) return false;
  return !all.some((o) => {
    const same = dot(o.normal, f.normal);
    if (o === f || Math.abs(same) < 0.95) return false;
    const [from, to] = same > 0 ? [o.from, o.to] : [-o.to, -o.from];
    if (Math.min(f.to, to) - Math.max(f.from, from) < length * 0.4) return false;
    if (same > 0) return f.d - o.d > 0.1 && f.d - o.d < 2.5;
    return o.tall && -f.d - o.d > -0.05 && -f.d - o.d < 0.5; // the back of a cupboard, facing the wall
  });
}

export function percentile(values: number[], part: number): number {
  const s = values.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * part))] ?? 0;
}

export const median = (values: number[]): number => percentile(values, 0.5);

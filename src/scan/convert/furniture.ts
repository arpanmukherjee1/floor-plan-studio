import { closestPointOnSegment, dist } from '../../geometry/vec';
import type { Id, Vec2 } from '../../types/model';
import type { ScanMarker } from '../types';
import { matchCatalog } from './furnitureMatch';
import type { SurfaceSamples } from './surfaceSamples';

/**
 * Finds furniture: whatever stands on the floor inside a room, away from the walls. Seen from above it is
 * split into patches of similar height, joined into boxes and matched against the catalog.
 */

export interface FoundItem {
  catalogItemId: Id;
  center: Vec2;
  size: { w: number; d: number; h: number };
  rotation: number;
  confidence: number;
}

export interface WallSegment {
  start: Vec2;
  end: Vec2;
  thickness: number;
}

const CELL = 0.05;
const MIN_HEIGHT = 0.15;
const WALL_SKIN = 0.08; // pictures, sockets, radiators and scan noise on the wall
const STEP = 0.22; // height change that separates two pieces standing together

interface HeightCell {
  cx: number;
  cy: number;
  top: number;
  samples: number[];
}

export function findFurniture(
  samples: SurfaceSamples,
  walls: WallSegment[],
  rooms: Vec2[][],
  ceiling: number,
  markers: ScanMarker[],
): FoundItem[] {
  const cells = heightCells(samples, walls, rooms, ceiling);
  const items = joinThinParts(patches(cells))
    .map((patch) => measure(samples, patch, walls, markers))
    .filter((i) => i !== null);
  return items.sort((a, b) => b.size.w * b.size.d - a.size.w * a.size.d);
}

function heightCells({ count, position: P }: SurfaceSamples, walls: WallSegment[], rooms: Vec2[][], ceiling: number): Map<string, HeightCell> {
  const cells = new Map<string, HeightCell>();
  const allowed = new Map<string, boolean>(); // cell well inside a room and off the walls
  for (let i = 0; i < count; i++) {
    const y = P[i * 3 + 1];
    if (y < 0.1 || y > ceiling - 0.25) continue;
    const p = { x: P[i * 3], y: P[i * 3 + 2] };
    const cx = Math.floor(p.x / CELL);
    const cy = Math.floor(p.y / CELL);
    const key = `${cx},${cy}`;
    let ok = allowed.get(key);
    if (ok === undefined) {
      const centre = { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL };
      ok = (!rooms.length || rooms.some((r) => insidePolygon(centre, r))) && wallGap(centre, walls).gap > WALL_SKIN;
      allowed.set(key, ok);
    }
    if (!ok) continue;
    const c = cells.get(key);
    if (c) {
      c.top = Math.max(c.top, y);
      c.samples.push(i);
    } else cells.set(key, { cx, cy, top: y, samples: [i] });
  }
  for (const [key, c] of cells) if (c.samples.length < 2 || c.top < MIN_HEIGHT) cells.delete(key);
  return cells;
}

/** Neighbouring cells of similar height. */
function patches(cells: Map<string, HeightCell>): HeightCell[][] {
  const left = new Set(cells.keys());
  const out: HeightCell[][] = [];
  // from the tallest down, so a cupboard is taken before the bed beside it
  for (const [key] of [...cells].sort((a, b) => b[1].top - a[1].top)) {
    if (!left.delete(key)) continue;
    const patch = [cells.get(key)!];
    for (let k = 0; k < patch.length; k++) {
      const c = patch[k];
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          const n = `${c.cx + dx},${c.cy + dy}`;
          const o = left.has(n) ? cells.get(n)! : null;
          if (!o || Math.abs(o.top - c.top) > STEP) continue;
          left.delete(n);
          patch.push(o);
        }
    }
    out.push(patch);
  }
  return out;
}

/** Backrests, armrests, headboards and legs belong to the larger piece they touch. */
function joinThinParts(all: HeightCell[][]): HeightCell[][] {
  const pieces = all.map((cells) => ({ cells, ...extent(cells) })).sort((a, b) => b.cells.length - a.cells.length);
  const out: typeof pieces = [];
  for (const p of pieces) {
    const thin = Math.min(p.x1 - p.x0, p.y1 - p.y0) < 0.33 && p.top < 1.35;
    const small = p.cells.length * CELL * CELL < 0.09;
    const host = (thin || small) && out.find((o) => touchLength(o.cells, p.cells) >= (small ? 1 : 0.3 / CELL) && inside(p, o, 0.3));
    if (host) {
      host.cells.push(...p.cells);
      Object.assign(host, extent(host.cells));
    } else out.push(p);
  }
  return out.filter((p) => p.cells.length * CELL * CELL > 0.05).map((p) => p.cells);
}

function extent(cells: HeightCell[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, top = 0;
  for (const c of cells) {
    x0 = Math.min(x0, c.cx * CELL);
    y0 = Math.min(y0, c.cy * CELL);
    x1 = Math.max(x1, (c.cx + 1) * CELL);
    y1 = Math.max(y1, (c.cy + 1) * CELL);
    top = Math.max(top, c.top);
  }
  return { x0, y0, x1, y1, top };
}

type Extent = ReturnType<typeof extent>;
const inside = (a: Extent, b: Extent, slack: number) =>
  a.x0 > b.x0 - slack && a.x1 < b.x1 + slack && a.y0 > b.y0 - slack && a.y1 < b.y1 + slack;

function touchLength(a: HeightCell[], b: HeightCell[]): number {
  const keys = new Set(a.map((c) => `${c.cx},${c.cy}`));
  const touches = (c: HeightCell) => [-1, 0, 1].some((dx) => [-1, 0, 1].some((dy) => keys.has(`${c.cx + dx},${c.cy + dy}`)));
  return b.filter(touches).length;
}

function measure(samples: SurfaceSamples, cells: HeightCell[], walls: WallSegment[], markers: ScanMarker[]): FoundItem | null {
  const { position: P, normal: N, area } = samples;
  const members = cells.flatMap((c) => c.samples);
  const range = (axis: 0 | 2): [number, number] => {
    const v = members.map((i) => P[i * 3 + axis]).sort((a, b) => a - b);
    return [v[Math.floor(v.length * 0.01)], v[Math.floor(v.length * 0.99)]];
  };
  let [x0, x1] = range(0);
  let [y0, y1] = range(2);
  // the side against a wall was hidden and its skin was cut away: grow the box to the wall
  const reach = 0.3;
  const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  const sides = [
    { from: { x: x0, y: mid.y }, normal: { x: -1, y: 0 }, grow: (g: number) => (x0 -= g) },
    { from: { x: x1, y: mid.y }, normal: { x: 1, y: 0 }, grow: (g: number) => (x1 += g) },
    { from: { x: mid.x, y: y0 }, normal: { x: 0, y: -1 }, grow: (g: number) => (y0 -= g) },
    { from: { x: mid.x, y: y1 }, normal: { x: 0, y: 1 }, grow: (g: number) => (y1 += g) },
  ].map((s) => {
    const gap = wallAhead(s.from, s.normal, walls, reach);
    if (gap !== null) s.grow(Math.max(0, gap - 0.01));
    return { ...s, touching: gap !== null };
  });
  const w = x1 - x0;
  const d = y1 - y0;
  if (w < 0.18 || d < 0.18) return null;

  const tops = cells.map((c) => c.top).sort((a, b) => a - b);
  const height = tops[Math.floor(tops.length * 0.97)];
  if (Math.min(...members.map((i) => P[i * 3 + 1])) > 1.1) return null; // hangs from wall or ceiling
  const ups = members.filter((i) => N[i * 3 + 1] > 0.8).map((i) => P[i * 3 + 1]).sort((a, b) => a - b);
  const surface = ups.length * area > 0.05 ? ups[ups.length >> 1] : height;
  const facing = members.filter((i) => Math.abs(N[i * 3 + 1]) < 0.4 && P[i * 3 + 1] < surface - 0.05).length * area;
  const open = 4 - sides.filter((s) => s.touching).length;
  const visible = (2 * (w + d) * open) / 4;
  const solidity = Math.min(1, facing / Math.max(0.05, visible * Math.max(0.1, surface - 0.1)));

  const marker = markers.find(
    (m) => m.position[0] > x0 - 0.15 && m.position[0] < x1 + 0.15 && m.position[2] > y0 - 0.15 && m.position[2] < y1 + 0.15,
  );
  const match = matchCatalog(
    { long: Math.max(w, d), short: Math.min(w, d), height, surface: Math.min(surface, height), solidity, againstWall: open < 4 },
    marker?.label,
  );
  if (!match) return null;

  // the front is on a long or short side depending on the item; its back is at the higher end or the wall
  const squarish = Math.max(w, d) < 1.25 * Math.min(w, d); // no long side to go by, so trust a single wall behind it
  const walled = sides.filter((s) => s.touching);
  const alongX = squarish && walled.length === 1 ? walled[0].normal.y !== 0 : w >= d === match.wide; // item width runs along plan x
  const options = sides.filter((s) => (s.normal.y !== 0) === alongX);
  const high = (s: (typeof sides)[number]) => {
    const half = members.filter((i) => (P[i * 3] - (x0 + x1) / 2) * s.normal.x + (P[i * 3 + 2] - (y0 + y1) / 2) * s.normal.y > (alongX ? d : w) * 0.3);
    return half.reduce((sum, i) => sum + P[i * 3 + 1], 0) / Math.max(1, half.length);
  };
  const lift = high(options[0]) - high(options[1]);
  const hasBack = height - surface > 0.15 && Math.abs(lift) > 0.08;
  const back = hasBack ? options[lift > 0 ? 0 : 1] : backToWall(options, walls);
  const front = { x: -back.normal.x, y: -back.normal.y };
  return {
    catalogItemId: match.id,
    center: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 },
    size: alongX ? { w, d, h: height } : { w: d, d: w, h: height },
    rotation: Math.atan2(-front.x, front.y), // front (0,1) at 0; plan rotation r turns it to (-sin r, cos r)
    confidence: Math.min(0.97, match.fit * (marker ? 1 : 0.9)),
  };
}

function backToWall<T extends { from: Vec2; touching: boolean }>(options: T[], walls: WallSegment[]): T {
  const touching = options.filter((o) => o.touching);
  if (touching.length === 1) return touching[0];
  return options.slice().sort((a, b) => wallGap(a.from, walls).gap - wallGap(b.from, walls).gap)[0];
}

/** Distance from a point to the nearest wall surface. */
function wallGap(p: Vec2, walls: WallSegment[]): { gap: number } {
  let gap = Infinity;
  for (const w of walls) gap = Math.min(gap, dist(p, closestPointOnSegment(p, w.start, w.end).point) - w.thickness / 2);
  return { gap };
}

/** Distance to a wall surface straight ahead, or null when none is within `reach`. */
function wallAhead(p: Vec2, dir: Vec2, walls: WallSegment[], reach: number): number | null {
  let best: number | null = null;
  for (const w of walls) {
    const { point } = closestPointOnSegment(p, w.start, w.end);
    const to = { x: point.x - p.x, y: point.y - p.y };
    const ahead = to.x * dir.x + to.y * dir.y;
    if (Math.hypot(to.x - dir.x * ahead, to.y - dir.y * ahead) > 0.2) continue;
    const gap = ahead - w.thickness / 2;
    if (ahead > 0 && gap < reach && (best === null || gap < best)) best = gap;
  }
  return best;
}

export function insidePolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

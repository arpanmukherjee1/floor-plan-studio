import type { Id, Vec2, Wall } from '../types/model';
import { len, normalize, perp, sub } from './vec';

/** Quantized key for an endpoint, so coincident points group together. */
export function endpointKey(p: Vec2, places = 3): string {
  const f = 10 ** places;
  return `${Math.round(p.x * f)},${Math.round(p.y * f)}`;
}

export interface WallEndFlags {
  start: boolean;
  end: boolean;
}

/** For each wall, whether its start/end is shared with another wall (a junction). */
export function wallConnections(walls: Wall[]): Map<Id, WallEndFlags> {
  const counts = new Map<string, number>();
  const bump = (p: Vec2) => {
    const k = endpointKey(p);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  };
  for (const w of walls) {
    bump(w.start);
    bump(w.end);
  }
  const res = new Map<Id, WallEndFlags>();
  for (const w of walls) {
    res.set(w.id, {
      start: (counts.get(endpointKey(w.start)) ?? 0) > 1,
      end: (counts.get(endpointKey(w.end)) ?? 0) > 1,
    });
  }
  return res;
}

/**
 * Footprint quad of a wall as a flat [x0,y0,...] array. Connected ends are extended by
 * half-thickness so adjacent walls overlap and fill the corner (cheap miter alternative).
 */
export function wallQuad(wall: Wall, flags: WallEndFlags): number[] {
  const dir = normalize(sub(wall.end, wall.start));
  if (dir.x === 0 && dir.y === 0) return [];
  const n = perp(dir);
  const h = wall.thickness / 2;
  const extS = flags.start ? h : 0;
  const extE = flags.end ? h : 0;
  const a: Vec2 = { x: wall.start.x - dir.x * extS, y: wall.start.y - dir.y * extS };
  const b: Vec2 = { x: wall.end.x + dir.x * extE, y: wall.end.y + dir.y * extE };
  return [
    a.x + n.x * h,
    a.y + n.y * h,
    b.x + n.x * h,
    b.y + n.y * h,
    b.x - n.x * h,
    b.y - n.y * h,
    a.x - n.x * h,
    a.y - n.y * h,
  ];
}

export const wallLength = (w: Wall): number => len(sub(w.end, w.start));
export const wallMid = (w: Wall): Vec2 => ({ x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 });
export const wallAngle = (w: Wall): number => Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x);

/** Unique endpoints (deduped by key) among the given walls. */
export function uniqueEndpoints(walls: Wall[]): Vec2[] {
  const seen = new Map<string, Vec2>();
  for (const w of walls) {
    seen.set(endpointKey(w.start), w.start);
    seen.set(endpointKey(w.end), w.end);
  }
  return [...seen.values()];
}

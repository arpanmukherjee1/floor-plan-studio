import { dot, normalize, perp, rotate, sub } from '../../geometry/vec';
import { wallLength } from '../../geometry/walls';
import type { Vec2, Wall } from '../../types/model';

/**
 * Plan-space maths for moving furniture in 3D: snapping backs to walls, sliding things along a wall,
 * overlap tests. Pure and unit-tested; no three.js. Rotation `r` is plan rotation (item front = +y).
 */
export interface Footprint {
  center: Vec2;
  rotation: number;
  w: number; // across the item (local x)
  d: number; // front to back (local z)
}

/** Reach of a rotated footprint along a unit vector, from its centre. */
export function halfExtent(f: Footprint, axis: Vec2): number {
  const x = rotate({ x: 1, y: 0 }, f.rotation);
  const z = rotate({ x: 0, y: 1 }, f.rotation);
  return (f.w / 2) * Math.abs(dot(x, axis)) + (f.d / 2) * Math.abs(dot(z, axis));
}

export interface WallFace {
  wall: Wall;
  side: 'left' | 'right';
  normal: Vec2; // unit, pointing away from the wall on this side
  along: number; // metres from wall.start
  gap: number; // face to footprint edge; negative when overlapping
}

/** The wall face nearest to each footprint, sorted by gap. Only faces the footprint actually sits in front of. */
export function facesNear(f: Footprint, walls: Wall[]): WallFace[] {
  const out: WallFace[] = [];
  for (const wall of walls) {
    const len = wallLength(wall);
    if (len < 0.05) continue;
    const dir = normalize(sub(wall.end, wall.start));
    const rel = sub(f.center, wall.start);
    const along = dot(rel, dir);
    const reach = halfExtent(f, dir);
    if (along + reach < 0.05 || along - reach > len - 0.05) continue;
    const left = perp(dir);
    const off = dot(rel, left);
    const side = off >= 0 ? 'left' : 'right';
    const normal = side === 'left' ? left : { x: -left.x, y: -left.y };
    out.push({ wall, side, normal, along, gap: Math.abs(off) - wall.thickness / 2 - halfExtent(f, normal) });
  }
  return out.sort((a, b) => a.gap - b.gap);
}

const PUSH_OUT = 0.6; // how deep into a wall we still push back out, m

/** Pull a footprint flush against up to two walls (a corner) and push it out of walls it entered. */
export function snapToWalls(f: Footprint, walls: Wall[], tolerance = 0.18): Vec2 {
  let center = f.center;
  let first: Vec2 | null = null;
  for (let i = 0; i < 2; i++) {
    const hit = facesNear({ ...f, center }, walls).find(
      (h) => h.gap < tolerance && h.gap > -PUSH_OUT && Math.abs(h.gap) > 1e-6 && (!first || Math.abs(dot(first, h.normal)) < 0.7),
    );
    if (!hit) break;
    center = { x: center.x - hit.normal.x * hit.gap, y: center.y - hit.normal.y * hit.gap };
    first = hit.normal;
  }
  return center;
}

/** Plan rotation that makes an item's front (+Z) look along `normal`. */
export const facing = (normal: Vec2): number => Math.atan2(-normal.x, normal.y);

/** New items turn their back to a wall they are dropped next to. */
export function rotationNearWall(center: Vec2, depth: number, walls: Wall[], reach = 0.45): number | null {
  const probe: Footprint = { center, rotation: 0, w: 0.02, d: 0.02 };
  const hit = facesNear(probe, walls)[0];
  return hit && hit.gap < depth / 2 + reach && hit.gap > -hit.wall.thickness ? facing(hit.normal) : null;
}

/** Centre and rotation for something hung on a wall face at `point`, kept within the wall's length. */
export function mountOnWall(point: Vec2, wall: Wall, side: 'left' | 'right', w: number, d: number): { center: Vec2; rotation: number } {
  const dir = normalize(sub(wall.end, wall.start));
  const left = perp(dir);
  const s = side === 'left' ? 1 : -1;
  const len = wallLength(wall);
  const raw = dot(sub(point, wall.start), dir);
  const along = len > w ? Math.min(len - w / 2, Math.max(w / 2, raw)) : len / 2;
  const off = s * (wall.thickness / 2 + d / 2);
  return {
    center: { x: wall.start.x + dir.x * along + left.x * off, y: wall.start.y + dir.y * along + left.y * off },
    rotation: facing({ x: left.x * s, y: left.y * s }),
  };
}

/** Which side of a wall a plan point is on. */
export const sideOf = (p: Vec2, wall: Wall): 'left' | 'right' =>
  dot(sub(p, wall.start), perp(normalize(sub(wall.end, wall.start)))) >= 0 ? 'left' : 'right';

const corners = (f: Footprint): Vec2[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const p = rotate({ x: (sx * f.w) / 2, y: (sy * f.d) / 2 }, f.rotation);
    return { x: f.center.x + p.x, y: f.center.y + p.y };
  });

/** Do two rotated rectangles overlap by more than `slack` metres? (separating axis test) */
export function footprintsOverlap(a: Footprint, b: Footprint, slack = 0.02): boolean {
  const pa = corners(a);
  const pb = corners(b);
  for (const f of [a, b])
    for (const axis of [rotate({ x: 1, y: 0 }, f.rotation), rotate({ x: 0, y: 1 }, f.rotation)]) {
      const ra = pa.map((p) => dot(p, axis));
      const rb = pb.map((p) => dot(p, axis));
      if (Math.min(Math.max(...ra), Math.max(...rb)) - Math.max(Math.min(...ra), Math.min(...rb)) <= slack) return false;
    }
  return true;
}

/** Footprint of a wall, for overlap tests against furniture. */
export function wallFootprint(w: Wall): Footprint {
  const dir = sub(w.end, w.start);
  return {
    center: { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 },
    rotation: Math.atan2(dir.y, dir.x),
    w: wallLength(w),
    d: w.thickness,
  };
}

/** Snap an angle to 15° steps, or freely when `fine`. */
export function snapAngle(rad: number, fine: boolean): number {
  const step = Math.PI / (fine ? 180 : 12);
  return Math.round(rad / step) * step;
}

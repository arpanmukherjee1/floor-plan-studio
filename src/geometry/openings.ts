import type { Id, Opening, OpeningKind, Vec2, Wall } from '../types/model';
import { closestPointOnSegment, dist2, normalize, perp, sub } from './vec';
import { wallLength } from './walls';

export interface WallHit {
  wallId: Id;
  offset: number; // m along wall from start
  point: Vec2;
  wall: Wall;
}

export const DEFAULT_DIMS: Record<OpeningKind, { width: number; height: number; sillHeight: number }> = {
  door: { width: 0.9, height: 2.1, sillHeight: 0 },
  window: { width: 1.2, height: 1.2, sillHeight: 0.9 },
  opening: { width: 1.0, height: 2.1, sillHeight: 0 },
};

/** Nearest wall to a world point (within maxDist meters) + offset along it. */
export function nearestWall(world: Vec2, walls: Wall[], maxDist = 0.6): WallHit | null {
  let best: WallHit | null = null;
  let bestD = maxDist * maxDist;
  for (const w of walls) {
    const { point, t } = closestPointOnSegment(world, w.start, w.end);
    const d2 = dist2(world, point);
    if (d2 <= bestD) {
      bestD = d2;
      best = { wallId: w.id, offset: t * wallLength(w), point, wall: w };
    }
  }
  return best;
}

/** World-space center of an opening at the given offset along a wall. */
export function openingCenter(wall: Wall, offset: number): Vec2 {
  const dir = normalize(sub(wall.end, wall.start));
  return { x: wall.start.x + dir.x * offset, y: wall.start.y + dir.y * offset };
}

export function wallDir(wall: Wall): Vec2 {
  return normalize(sub(wall.end, wall.start));
}
export function wallNormal(wall: Wall): Vec2 {
  return perp(wallDir(wall));
}

/** Clamp an offset so the opening (with jambs) stays within the wall. */
export function clampOffset(offset: number, width: number, wallLen: number, jamb = 0.05): number {
  const half = width / 2;
  const min = half + jamb;
  const max = wallLen - half - jamb;
  if (max < min) return wallLen / 2;
  return Math.max(min, Math.min(max, offset));
}

export const DOOR_STYLES = ['panel', 'flush', 'glazed', 'sliding', 'roller', 'sectional', 'barn'] as const;
export type DoorStyle = (typeof DOOR_STYLES)[number];

/** Doors that go up instead of swinging. `flipFacing` means raised. */
export const goesUp = (style: DoorStyle): boolean => style === 'roller' || style === 'sectional';
/** A door people walk in by, as against one for vehicles, goods or the garden. */
export const forVisitors = (style: DoorStyle): boolean => !goesUp(style) && style !== 'barn' && style !== 'sliding';
export type WindowStyle = 'casement' | 'grid' | 'picture';

/** The style an opening is drawn in: the chosen one, or one that suits its size. */
export function doorStyle(o: Opening): DoorStyle {
  const chosen = DOOR_STYLES.find((s) => s === o.style);
  if (chosen) return chosen;
  return o.width >= 1.6 ? 'sliding' : 'panel';
}

export function windowStyle(o: Opening): WindowStyle {
  if (o.style === 'casement' || o.style === 'grid' || o.style === 'picture') return o.style;
  return o.width > 2 || o.height > 1.8 ? 'picture' : 'casement';
}

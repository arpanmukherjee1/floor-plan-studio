import type { Id, SnapSettings, Vec2, Wall } from '../types/model';
import { closestPointOnSegment, dist2 } from './vec';

export type SnapKind = 'endpoint' | 'wall' | 'angle' | 'grid' | 'free';

export interface SnapResult {
  point: Vec2;
  kind: SnapKind;
  wallId?: Id;
}

export interface SnapContext {
  walls: Wall[];
  gridSize: number;
  snap: SnapSettings;
  zoom: number; // px per meter (to convert pixel tolerance to world units)
  pixelTolerance?: number; // default 10
  lastPoint?: Vec2 | null; // previous vertex (enables angle snap)
  ortho?: boolean; // force 90° increments (Shift)
  excludeWallIds?: Set<Id>;
}

/**
 * Resolve a raw world point to a snapped point. First match wins:
 * endpoint → point-on-wall → angle (relative to lastPoint) → grid → free.
 */
export function snapPoint(world: Vec2, ctx: SnapContext): SnapResult {
  const tol = (ctx.pixelTolerance ?? 10) / Math.max(ctx.zoom, 1e-3);
  const tol2 = tol * tol;

  // 1 + 2: object snaps (endpoints, then points on walls)
  if (ctx.snap.endpoint) {
    let bestEp: { p: Vec2; d2: number; id: Id } | null = null;
    for (const w of ctx.walls) {
      if (ctx.excludeWallIds?.has(w.id)) continue;
      for (const ep of [w.start, w.end]) {
        const d2 = dist2(world, ep);
        if (d2 <= tol2 && (!bestEp || d2 < bestEp.d2)) bestEp = { p: ep, d2, id: w.id };
      }
    }
    if (bestEp) return { point: { x: bestEp.p.x, y: bestEp.p.y }, kind: 'endpoint', wallId: bestEp.id };

    let bestOn: { p: Vec2; d2: number; id: Id } | null = null;
    for (const w of ctx.walls) {
      if (ctx.excludeWallIds?.has(w.id)) continue;
      const { point } = closestPointOnSegment(world, w.start, w.end);
      const d2 = dist2(world, point);
      if (d2 <= tol2 && (!bestOn || d2 < bestOn.d2)) bestOn = { p: point, d2, id: w.id };
    }
    if (bestOn) return { point: bestOn.p, kind: 'wall', wallId: bestOn.id };
  }

  // 3: angle snap relative to the previous vertex
  if (ctx.lastPoint && (ctx.ortho || ctx.snap.angle)) {
    const stepDeg = ctx.ortho ? 90 : ctx.snap.angleStepDeg;
    const dx = world.x - ctx.lastPoint.x;
    const dy = world.y - ctx.lastPoint.y;
    const r = Math.hypot(dx, dy);
    if (r > 1e-6) {
      const step = (stepDeg * Math.PI) / 180;
      const ang = Math.round(Math.atan2(dy, dx) / step) * step;
      const length = ctx.snap.grid ? Math.max(ctx.gridSize, Math.round(r / ctx.gridSize) * ctx.gridSize) : r;
      return {
        point: { x: ctx.lastPoint.x + Math.cos(ang) * length, y: ctx.lastPoint.y + Math.sin(ang) * length },
        kind: 'angle',
      };
    }
  }

  // 4: grid snap
  if (ctx.snap.grid) {
    return {
      point: {
        x: Math.round(world.x / ctx.gridSize) * ctx.gridSize,
        y: Math.round(world.y / ctx.gridSize) * ctx.gridSize,
      },
      kind: 'grid',
    };
  }

  // 5: free
  return { point: { x: world.x, y: world.y }, kind: 'free' };
}

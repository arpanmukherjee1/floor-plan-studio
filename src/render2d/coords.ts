import type { View2D } from '../state/viewStore';
import type { Vec2 } from '../types/model';

/** World (meters) -> screen (px), matching a Konva stage with scale=zoom, position=(panX,panY). */
export const worldToScreen = (p: Vec2, v: View2D): Vec2 => ({
  x: p.x * v.zoom + v.panX,
  y: p.y * v.zoom + v.panY,
});

/** Screen (px) -> world (meters). */
export const screenToWorld = (s: Vec2, v: View2D): Vec2 => ({
  x: (s.x - v.panX) / v.zoom,
  y: (s.y - v.panY) / v.zoom,
});

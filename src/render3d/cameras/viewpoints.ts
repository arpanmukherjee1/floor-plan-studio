/** Where cameras start: the overall view for orbiting, and a good spot to stand in for walking. Pure maths. */
import { polygonCentroid } from '../../geometry/rooms';
import type { Floor, Vec2 } from '../../types/model';

export const EYE_HEIGHT = 1.6;

export interface PlanBounds {
  cx: number;
  cz: number;
  size: number;
}

function extent(points: Vec2[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function planBounds(floors: Floor[]): PlanBounds {
  const points = floors.flatMap((f) => f.walls.flatMap((w) => [w.start, w.end]));
  if (!points.length) return { cx: 0, cz: 0, size: 6 };
  const e = extent(points);
  return { cx: (e.minX + e.maxX) / 2, cz: (e.minY + e.maxY) / 2, size: Math.max(e.maxX - e.minX, e.maxY - e.minY, 4) };
}

/** Stand near the back of the largest room and look along its longer side, not into a wall. */
export function walkStart(floor: Floor | undefined): { start: [number, number]; look: [number, number] } {
  const room = floor?.rooms.length ? floor.rooms.reduce((a, b) => (b.areaSqm > a.areaSqm ? b : a)) : null;
  const points = room?.boundary ?? floor?.walls.flatMap((w) => [w.start, w.end]) ?? [];
  if (!points.length) return { start: [0, 0], look: [1, 0] };
  const e = extent(points);
  const c = room ? polygonCentroid(room.boundary) : { x: (e.minX + e.maxX) / 2, y: (e.minY + e.maxY) / 2 };
  const wide = e.maxX - e.minX >= e.maxY - e.minY;
  const look: [number, number] = wide ? [1, 0] : [0, 1];
  const back = Math.max(0, (wide ? e.maxX - e.minX : e.maxY - e.minY) / 2 - 0.7);
  return { start: [c.x - look[0] * back, c.y - look[1] * back], look };
}

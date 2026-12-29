import { polygonCentroid } from '../geometry/rooms';
import { pointInPolygon } from '../geometry/roomFaces';
import { closestPointOnSegment, dist } from '../geometry/vec';
import type { Vec2 } from '../types/model';

export interface Blocker {
  center: Vec2;
  halfW: number;
  halfD: number;
}

const ENOUGH = 0.75; // metres of clear space around a room label

/** Where to write a room's name: the clear spot nearest the middle, away from furniture and walls. */
export function labelSpot(boundary: Vec2[], blockers: Blocker[]): Vec2 {
  const middle = polygonCentroid(boundary);
  const xs = boundary.map((p) => p.x);
  const ys = boundary.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  let best = middle;
  let bestScore = -Infinity;
  const STEPS = 14;
  for (let i = 0; i <= STEPS; i++)
    for (let j = 0; j <= STEPS; j++) {
      // the middle itself is tried first so an empty room keeps a centred label
      const p = i === 0 && j === 0 ? middle : { x: x0 + ((x1 - x0) * i) / STEPS, y: y0 + ((y1 - y0) * j) / STEPS };
      if (!pointInPolygon(p, boundary)) continue;
      let clear = ENOUGH;
      boundary.forEach((a, k) => {
        clear = Math.min(clear, dist(p, closestPointOnSegment(p, a, boundary[(k + 1) % boundary.length]).point));
      });
      for (const b of blockers) {
        const dx = Math.abs(p.x - b.center.x) - b.halfW;
        const dy = (Math.abs(p.y - b.center.y) - b.halfD) * 1.6; // labels are wide, not tall
        clear = Math.min(clear, Math.max(dx, dy) < 0 ? Math.max(dx, dy) : Math.hypot(Math.max(dx, 0), Math.max(dy, 0)));
      }
      const score = clear - dist(p, middle) * 0.06;
      if (score > bestScore + 1e-6) [best, bestScore] = [p, score];
    }
  return best;
}

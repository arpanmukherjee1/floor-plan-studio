import type { Vec2 } from '../../types/model';
import { boundsOf, edgeDistance, pointInPolygon } from './polygon';

/** Repeatable randomness, so planting and boards look the same on every render and in photo mode. */

export type Random = () => number;

export function seeded(seed: string | number): Random {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const between = (r: Random, lo: number, hi: number): number => lo + (hi - lo) * r();

/**
 * Scatter points in a polygon at least `spacing` apart and `margin` from the edge.
 * `taken` lists circles to stay clear of (bigger plants already placed).
 */
export function scatter(
  poly: Vec2[],
  spacing: number,
  margin: number,
  random: Random,
  taken: { x: number; y: number; r: number }[] = [],
): Vec2[] {
  const b = boundsOf(poly);
  const out: Vec2[] = [];
  const step = spacing * 0.92;
  let row = 0;
  // jittered hexagonal grid: even cover without the clumps and holes of pure random points
  for (let y = b.minY + margin; y <= b.maxY - margin + 1e-6; y += step * 0.866, row++) {
    for (let x = b.minX + margin + (row % 2 ? step / 2 : 0); x <= b.maxX - margin + 1e-6; x += step) {
      const p = { x: x + (random() - 0.5) * spacing * 0.35, y: y + (random() - 0.5) * spacing * 0.35 };
      if (!pointInPolygon(p, poly) || edgeDistance(p, poly) < margin * 0.8) continue;
      if (taken.some((t) => Math.hypot(t.x - p.x, t.y - p.y) < t.r)) continue;
      out.push(p);
    }
  }
  return out;
}

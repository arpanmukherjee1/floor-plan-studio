import type { Vec2 } from '../types/model';

/** Small polygon queries shared by the shell builders. */

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Direction (radians) of the long side of the tightest rectangle around the polygon.
 * Floorboards run this way. Only edge directions need testing. Near-square rooms return the first best edge.
 */
export function longAxisAngle(poly: Vec2[]): number {
  let bestArea = Infinity;
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of poly) {
      const u = p.x * c + p.y * s;
      const v = p.y * c - p.x * s;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const area = (u1 - u0) * (v1 - v0);
    if (area < bestArea - 1e-6) {
      bestArea = area;
      best = u1 - u0 >= v1 - v0 ? angle : angle + Math.PI / 2;
    }
  }
  // Fold to one half turn, so opposite edges give the same answer.
  const folded = ((best % Math.PI) + Math.PI) % Math.PI;
  return folded > Math.PI - 1e-6 ? 0 : folded;
}

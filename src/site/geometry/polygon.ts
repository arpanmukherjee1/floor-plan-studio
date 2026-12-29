import type { Vec2 } from '../../types/model';
import { cross, dist, normalize, sub } from '../../geometry/vec';

/**
 * Plan-space polygon helpers shared by the site's 2D and 3D code. No three.js in this folder.
 * "Oriented" polygons have a positive shoelace area; the outside of edge a->b is then (d.y, -d.x).
 */

export function signedArea(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) a += cross(poly[i], poly[(i + 1) % poly.length]);
  return a / 2;
}

export const area = (poly: Vec2[]): number => Math.abs(signedArea(poly));

export const orient = (poly: Vec2[]): Vec2[] => (signedArea(poly) < 0 ? [...poly].reverse() : poly);

/** Drop repeated points and points on a straight line. */
export function simplify(poly: Vec2[], eps = 1e-4): Vec2[] {
  const unique = poly.filter((p, i) => dist(p, poly[(i + poly.length - 1) % poly.length]) > eps);
  return unique.filter((p, i) => {
    const a = normalize(sub(p, unique[(i + unique.length - 1) % unique.length]));
    const b = normalize(sub(unique[(i + 1) % unique.length], p));
    return Math.abs(cross(a, b)) > eps || a.x * b.x + a.y * b.y < 0;
  });
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Distance to the nearest edge of the polygon, inside or out. */
export function edgeDistance(p: Vec2, poly: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t));
  }
  return best;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export function boundsOf(points: Vec2[]): Bounds {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of points) {
    b.minX = Math.min(b.minX, p.x);
    b.minY = Math.min(b.minY, p.y);
    b.maxX = Math.max(b.maxX, p.x);
    b.maxY = Math.max(b.maxY, p.y);
  }
  return b;
}

export const rect = (minX: number, minY: number, maxX: number, maxY: number): Vec2[] => [
  { x: minX, y: minY },
  { x: maxX, y: minY },
  { x: maxX, y: maxY },
  { x: minX, y: maxY },
];

/**
 * Move every edge outward by `d` (inward when negative) and re-join the corners with mitres.
 * `d` can differ per edge (edge i runs from point i to i + 1). Expects an oriented polygon and
 * keeps the point count, so ring geometry can pair the two outlines index by index.
 */
export function offsetPolygon(poly: Vec2[], d: number | number[]): Vec2[] {
  const n = poly.length;
  const at = (i: number) => (typeof d === 'number' ? d : d[i]);
  return poly.map((p, i) => {
    const h = (i + n - 1) % n;
    const u = normalize(sub(p, poly[h]));
    const w = normalize(sub(poly[(i + 1) % n], p));
    const nu = { x: u.y, y: -u.x };
    const nw = { x: w.y, y: -w.x };
    const k = cross(u, w);
    if (Math.abs(k) < 1e-3) {
      const m = (at(h) + at(i)) / 2;
      return { x: p.x + nw.x * m, y: p.y + nw.y * m };
    }
    // intersect the two shifted lines; very sharp corners are blunted
    const a = { x: p.x + nu.x * at(h), y: p.y + nu.y * at(h) };
    const b = { x: p.x + nw.x * at(i), y: p.y + nw.y * at(i) };
    const t = cross(sub(b, a), w) / k;
    const q = { x: a.x + u.x * t, y: a.y + u.y * t };
    const limit = 4 * Math.max(Math.abs(at(h)), Math.abs(at(i)));
    const l = dist(p, q);
    return l > limit ? { x: p.x + ((q.x - p.x) * limit) / l, y: p.y + ((q.y - p.y) * limit) / l } : q;
  });
}

/** Keep the part of a convex polygon where `side(p) >= 0` (side must be linear). */
export function clipHalfPlane(poly: Vec2[], side: (p: Vec2) => number): Vec2[] {
  const out: Vec2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa >= 0 !== sb >= 0) {
      const t = sa / (sa - sb);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  });
  return out;
}

/** Direction of the longest edge, the natural axis for boards and roof ridges. */
export function mainAngle(poly: Vec2[]): number {
  let best = -1;
  let angle = 0;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (dist(a, b) > best + 1e-6) {
      best = dist(a, b);
      angle = Math.atan2(b.y - a.y, b.x - a.x);
    }
  });
  return angle;
}

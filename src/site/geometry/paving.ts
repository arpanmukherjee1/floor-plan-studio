import type { Vec2 } from '../../types/model';
import { dist, lerp, rotate } from '../../geometry/vec';
import { boundsOf, mainAngle, offsetPolygon, orient } from './polygon';

/** Splits outlines into the single stones and boards that make edging, coping and decks. */

/**
 * Edging stones along a polygon, between the outlines offset by `inner` and `outer` (outside is
 * positive). Corners are mitred; stones are about `length` long with `gap` between them.
 */
export function borderPieces(poly: Vec2[], inner: number, outer: number, length: number, gap = 0.004): Vec2[][] {
  const line = orient(poly);
  const a = offsetPolygon(line, outer);
  const b = offsetPolygon(line, inner);
  const out: Vec2[][] = [];
  for (let i = 0; i < line.length; i++) {
    const j = (i + 1) % line.length;
    const l = Math.min(dist(a[i], a[j]), dist(b[i], b[j]));
    if (l < 0.02) continue;
    const n = Math.max(1, Math.round(l / length));
    const g = Math.min(gap / l / 2, 0.2 / n);
    for (let k = 0; k < n; k++) {
      const t0 = k / n + g;
      const t1 = (k + 1) / n - g;
      out.push([lerp(a[i], a[j], t0), lerp(a[i], a[j], t1), lerp(b[i], b[j], t1), lerp(b[i], b[j], t0)]);
    }
  }
  return out;
}

export interface Board {
  /** Four corners, oriented; edge 0 runs along the board. */
  outline: Vec2[];
  angle: number;
  row: number;
}

/** x where the polygon crosses the horizontal line y, sorted. */
function crossings(poly: Vec2[], y: number): number[] {
  const xs: number[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
  });
  return xs.sort((p, q) => p - q);
}

/** Deck boards running along `angle` (default: the longest side), cut to the outline with staggered joints. */
export function deckBoards(poly: Vec2[], width = 0.14, gap = 0.006, maxLength = 3.6, angle = mainAngle(poly)): Board[] {
  const local = poly.map((p) => rotate(p, -angle));
  const { minY, maxY } = boundsOf(local);
  const rows = Math.max(1, Math.round((maxY - minY) / (width + gap)));
  const pitch = (maxY - minY) / rows;
  const boards: Board[] = [];
  for (let row = 0; row < rows; row++) {
    const y0 = minY + row * pitch + gap / 2;
    const y1 = minY + (row + 1) * pitch - gap / 2;
    const middle = crossings(local, (y0 + y1) / 2);
    // slanted ends follow the outline where both board edges meet the same sides of it
    const lo = crossings(local, y0);
    const hi = crossings(local, y1);
    const slanted = lo.length === middle.length && hi.length === middle.length;
    for (let i = 0; i + 1 < middle.length; i += 2) {
      const [l0, r0, l1, r1] = slanted ? [lo[i], lo[i + 1], hi[i], hi[i + 1]] : [middle[i], middle[i + 1], middle[i], middle[i + 1]];
      const start = Math.min(l0, l1);
      const end = Math.max(r0, r1);
      const cuts = [start];
      for (let c = start + (row % 2 ? maxLength : maxLength / 2); c < end - 0.4; c += maxLength) cuts.push(c);
      cuts.push(end);
      for (let k = 0; k + 1 < cuts.length; k++) {
        const first = k === 0;
        const last = k + 2 === cuts.length;
        const a = cuts[k] + gap / 4;
        const b = cuts[k + 1] - gap / 4;
        const quad = [
          { x: first ? l0 : a, y: y0 },
          { x: last ? r0 : b, y: y0 },
          { x: last ? r1 : b, y: y1 },
          { x: first ? l1 : a, y: y1 },
        ];
        boards.push({ outline: quad.map((p) => rotate(p, angle)), angle, row });
      }
    }
  }
  return boards;
}

/** Dashed centre line of a street. Drives (too short or narrow for two lanes) get none. */
export function laneMarks(poly: Vec2[], dash = 3, gap = 4.5, width = 0.12): Vec2[][] {
  const angle = mainAngle(poly);
  const { minX, minY, maxX, maxY } = boundsOf(poly.map((p) => rotate(p, -angle)));
  if (maxX - minX < 20 || maxY - minY < 4.8) return [];
  const y = (minY + maxY) / 2;
  const out: Vec2[][] = [];
  for (let x = minX + gap / 2; x + dash < maxX; x += dash + gap)
    out.push([{ x, y: y - width / 2 }, { x: x + dash, y: y - width / 2 }, { x: x + dash, y: y + width / 2 }, { x, y: y + width / 2 }].map((p) => rotate(p, angle)));
  return out;
}

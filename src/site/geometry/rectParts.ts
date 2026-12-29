import type { Vec2 } from '../../types/model';
import { pointInPolygon, type Bounds } from './polygon';

/** Splits an axis-aligned plan (L, T, U …) into roof wings. */

export interface RectPart extends Bounds {
  /** Axis the ridge runs along. */
  ridge: 'x' | 'y';
  /** Side running into another wing's roof: 0 min y, 1 max x, 2 max y, 3 min x. */
  joined?: 0 | 1 | 2 | 3;
}

const EPS = 1e-4;
const width = (r: Bounds) => r.maxX - r.minX;
const depth = (r: Bounds) => r.maxY - r.minY;

/** The deepest rectangle comes first, then whatever is left over, each attached to an earlier one. */
export function splitIntoRects(poly: Vec2[]): RectPart[] {
  const xs = levels(poly.map((p) => p.x));
  const ys = levels(poly.map((p) => p.y));
  const open = new Set<string>();
  for (let i = 0; i + 1 < xs.length; i++)
    for (let j = 0; j + 1 < ys.length; j++)
      if (pointInPolygon({ x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 }, poly)) open.add(`${i},${j}`);

  const parts: RectPart[] = [];
  while (open.size) {
    let best: { score: number; cells: string[]; b: Bounds } | null = null;
    for (let i0 = 0; i0 < xs.length - 1; i0++)
      for (let j0 = 0; j0 < ys.length - 1; j0++)
        for (let i1 = i0; i1 < xs.length - 1; i1++)
          for (let j1 = j0; j1 < ys.length - 1; j1++) {
            const cells: string[] = [];
            for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cells.push(`${i},${j}`);
            if (!cells.every((c) => open.has(c))) continue;
            const b = { minX: xs[i0], minY: ys[j0], maxX: xs[i1 + 1], maxY: ys[j1 + 1] };
            const area = width(b) * depth(b);
            const score = parts.length ? area : Math.min(width(b), depth(b)) * 1000 + area;
            if (!best || score > best.score + EPS) best = { score, cells, b };
          }
    if (!best) break;
    best.cells.forEach((c) => open.delete(c));
    parts.push(attach(best.b, parts));
  }
  return parts;
}

function levels(values: number[]): number[] {
  return [...values].sort((a, b) => a - b).filter((v, i, all) => i === 0 || v - all[i - 1] > EPS);
}

/** Turn the ridge towards the neighbour and extend the wing up to the neighbour's ridge. */
function attach(b: Bounds, placed: RectPart[]): RectPart {
  const own: RectPart = { ...b, ridge: width(b) >= depth(b) - EPS ? 'x' : 'y' };
  let hit: { side: 0 | 1 | 2 | 3; host: RectPart; contact: number } | null = null;
  for (const host of placed) {
    const overX = Math.min(b.maxX, host.maxX) - Math.max(b.minX, host.minX);
    const overY = Math.min(b.maxY, host.maxY) - Math.max(b.minY, host.minY);
    const touching: [0 | 1 | 2 | 3, boolean, number][] = [
      [0, Math.abs(b.minY - host.maxY) < EPS, overX],
      [1, Math.abs(b.maxX - host.minX) < EPS, overY],
      [2, Math.abs(b.maxY - host.minY) < EPS, overX],
      [3, Math.abs(b.minX - host.maxX) < EPS, overY],
    ];
    for (const [side, touches, contact] of touching)
      if (touches && contact > EPS && contact > (hit?.contact ?? 0)) hit = { side, host, contact };
  }
  if (!hit) return own;
  const { side, host } = hit;
  const alongY = side === 0 || side === 2;
  const span = alongY ? width(b) : depth(b);
  const hostHalf = Math.min(width(host), depth(host)) / 2;
  if (span / 2 > hostHalf + EPS) return own; // a taller roof would poke out of the far side
  const part: RectPart = { ...b, ridge: alongY ? 'y' : 'x', joined: side };
  if (side === 0) part.minY -= hostHalf;
  if (side === 1) part.maxX += hostHalf;
  if (side === 2) part.maxY += hostHalf;
  if (side === 3) part.minX -= hostHalf;
  return part;
}

import type { CustomPart } from '../../types/model';
import type { Triangles } from './surface';

/** Taper, twist and bend: point maps along the part's height (local Y). */

type Deform = Pick<CustomPart, 'size' | 'taper' | 'twist' | 'bend'>;

export const isDeformed = (p: Deform) => !!(p.taper || p.twist || p.bend);

/** Taper narrows the top, twist turns it, a positive bend curls both ends towards +Z. */
export function deformPoint([x, y, z]: number[], p: Deform): number[] {
  const h = p.size.y || 1;
  const t = Math.max(0, Math.min(1, y / h + 0.5));
  const k = 1 - p.taper * t;
  x *= k;
  z *= k;
  if (p.twist) {
    const a = p.twist * t, c = Math.cos(a), s = Math.sin(a);
    [x, z] = [x * c + z * s, -x * s + z * c];
  }
  if (Math.abs(p.bend) > 1e-4) {
    const r = h / p.bend, a = y / r;
    [y, z] = [(r - z) * Math.sin(a), r - (r - z) * Math.cos(a)];
  }
  return [x, y, z];
}

/** Cut triangles into `slices` height bands so twist and bend have something to curve. */
export function sliceByHeight(tris: Triangles, height: number, slices: number): Triangles {
  type Corner = number[]; // x y z u v
  let polys: Corner[][] = [];
  for (let i = 0; i < tris.positions.length / 9; i++)
    polys.push([0, 1, 2].map((c) => [
      ...tris.positions.slice(i * 9 + c * 3, i * 9 + c * 3 + 3),
      ...tris.uvs.slice(i * 6 + c * 2, i * 6 + c * 2 + 2),
    ]));
  for (let s = 1; s < slices; s++) {
    const y = (s / slices - 0.5) * height;
    polys = polys.flatMap((poly) => split(poly, y));
  }
  const out: Triangles = { positions: [], uvs: [] };
  for (const poly of polys)
    for (let i = 1; i + 1 < poly.length; i++)
      for (const c of [poly[0], poly[i], poly[i + 1]]) {
        out.positions.push(c[0], c[1], c[2]);
        out.uvs.push(c[3], c[4]);
      }
  return out;

  function split(poly: Corner[], y: number): Corner[][] {
    const eps = 1e-7;
    if (poly.every((c) => c[1] >= y - eps) || poly.every((c) => c[1] <= y + eps)) return [poly];
    const below: Corner[] = [], above: Corner[] = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length];
      if (a[1] <= y + eps) below.push(a);
      if (a[1] >= y - eps) above.push(a);
      if ((a[1] < y - eps && b[1] > y + eps) || (a[1] > y + eps && b[1] < y - eps)) {
        const [lo, hi] = a[1] < b[1] ? [a, b] : [b, a]; // same result from both triangles on this edge
        const t = (y - lo[1]) / (hi[1] - lo[1]);
        const m = lo.map((v, k) => v + (hi[k] - v) * t);
        m[1] = y;
        below.push(m);
        above.push(m);
      }
    });
    return [below, above];
  }
}

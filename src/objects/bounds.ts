import type { CustomObject, CustomPart } from '../types/model';
import { rotateEuler } from './geometry/cage';
import { deformPoint, isDeformed } from './geometry/deform';

/** Part and object extents without building geometry (no three.js: the 2D plan uses this too). */

export interface Extents {
  min: [number, number, number];
  max: [number, number, number];
}

export const AXES = ['x', 'y', 'z'] as const;

/** Object-space box around a part's (deformed, rotated) bounding box. */
export function partExtents(p: CustomPart): Extents {
  const out: Extents = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  const ys = isDeformed(p) ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.5, 0.5];
  for (const x of [-0.5, 0.5])
    for (const y of ys)
      for (const z of [-0.5, 0.5]) {
        const local = deformPoint([x * p.size.x, y * p.size.y, z * p.size.z], p);
        rotateEuler(local, p.rotation).forEach((v, i) => {
          const w = v + p.position[AXES[i]];
          out.min[i] = Math.min(out.min[i], w);
          out.max[i] = Math.max(out.max[i], w);
        });
      }
  return out;
}

export function partsExtents(parts: CustomPart[]): Extents {
  const all = parts.map(partExtents);
  const pick = (fn: (...v: number[]) => number, side: 'min' | 'max') =>
    [0, 1, 2].map((i) => (all.length ? fn(...all.map((e) => e[side][i])) : 0)) as [number, number, number];
  return { min: pick(Math.min, 'min'), max: pick(Math.max, 'max') };
}

/** Ceiling height wall and ceiling items are modelled for; `itemElevation` corrects for other rooms. */
export const NOMINAL_CEILING = 2.7;
const WALL_CENTRE = 1.5;

/**
 * How far a placed object is raised from where it was modelled, so `transform.y = 0` puts it where it
 * belongs: lamps touch the ceiling, wall pieces hang at eye level. Part of the object, like `mountHeight`.
 */
export function mountLift(o: CustomObject): number {
  if (o.mount !== 'ceiling' && o.mount !== 'wall') return 0;
  const { min, max } = partsExtents(o.parts.filter((p) => !p.hidden));
  return o.mount === 'ceiling' ? NOMINAL_CEILING - max[1] : WALL_CENTRE - (min[1] + max[1]) / 2;
}

/** Top of the object at a point (object-local), for small things set on it. 0 = nothing there. */
export function surfaceHeightAt(o: CustomObject, x: number, z: number): number {
  const over = o.parts.filter((p) => !p.hidden).map(partExtents).filter(({ min, max }) => x >= min[0] && x <= max[0] && z >= min[2] && z <= max[2]);
  return Math.max(0, ...over.map((e) => e.max[1]));
}

/** Size of the object around its own origin (origin = footprint centre), for plan symbols and picking. */
export function customObjectSize(o: CustomObject | undefined): { w: number; d: number; h: number } {
  const { min, max } = partsExtents((o?.parts ?? []).filter((p) => !p.hidden));
  return {
    w: Math.max(0.1, 2 * Math.max(-min[0], max[0])),
    d: Math.max(0.1, 2 * Math.max(-min[2], max[2])),
    h: Math.max(0.05, max[1]),
  };
}

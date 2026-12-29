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

/** Size of the object around its own origin (origin = footprint centre), for plan symbols and picking. */
export function customObjectSize(o: CustomObject | undefined): { w: number; d: number; h: number } {
  const { min, max } = partsExtents((o?.parts ?? []).filter((p) => !p.hidden));
  return {
    w: Math.max(0.1, 2 * Math.max(-min[0], max[0])),
    d: Math.max(0.1, 2 * Math.max(-min[2], max[2])),
    h: Math.max(0.05, max[1]),
  };
}

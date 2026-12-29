import type { Extents } from '../bounds';

/** Lining a dragged selection up with the parts around it. Pure; metres. */

export interface Guide {
  axis: 0 | 1 | 2;
  at: number;
  /** The part it lines up with. */
  with: Extents;
}

/**
 * Shift that brings the moving box's edges or middle in line with another part's (or the object's centre
 * and the floor), per axis, when one is within `reach`. Only `axes` are touched.
 */
export function snapToParts(moving: Extents, others: Extents[], reach: number, axes: readonly number[]): { shift: [number, number, number]; guides: Guide[] } {
  const shift: [number, number, number] = [0, 0, 0];
  const guides: Guide[] = [];
  const object: Extents = { min: [0, 0, 0], max: [0, 0, 0] };
  for (const i of axes as (0 | 1 | 2)[]) {
    const mine = [moving.min[i], (moving.min[i] + moving.max[i]) / 2, moving.max[i]];
    let best: { d: number; at: number; with: Extents } | null = null;
    const offer = (from: number, at: number, e: Extents) => {
      const d = at - from;
      if (Math.abs(d) <= reach && (!best || Math.abs(d) < Math.abs(best.d) - 1e-6)) best = { d, at, with: e };
    };
    for (const e of others) {
      offer(mine[1], (e.min[i] + e.max[i]) / 2, e);
      for (const at of [e.min[i], e.max[i]]) for (const from of [mine[0], mine[2]]) offer(from, at, e);
    }
    offer(i === 1 ? mine[0] : mine[1], 0, object);
    if (best) {
      const { d, at, with: e } = best as { d: number; at: number; with: Extents };
      shift[i] = d;
      if (e !== object) guides.push({ axis: i, at, with: e });
    }
  }
  return { shift, guides };
}

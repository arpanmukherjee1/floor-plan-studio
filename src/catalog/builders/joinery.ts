import type { Kit } from './kit';
import { box, cylinder, pipe } from './shapes';

/** Shared cabinet parts: carcasses, fronts and handles, all with real shadow gaps. */

export const GAP = 0.003; // m between fronts
const BOARD = 0.018;

/** Closed cabinet body, bottom at y. Slightly shallower than the fronts that cover it. */
export function carcass(kit: Kit, slot: string, w: number, h: number, d: number, y: number, x = 0, z = 0): void {
  kit.add(slot, box(w, h, d - BOARD, 0.0015), { at: [x, y + h / 2, z - BOARD / 2], grain: 'y' });
}

export interface Front {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Front plane of the cabinet. */
  z: number;
}

/** Door or drawer front with a gap all round. x, y are its centre. */
export function front(kit: Kit, slot: string, { x, y, w, h, z }: Front, grain: 'x' | 'y' = 'y'): void {
  kit.add(slot, box(w - GAP, h - GAP, BOARD, 0.002), { at: [x, y, z - BOARD / 2 + 0.001], grain });
}

/** Slim bar on two posts, centred on x, y. */
export function barHandle(kit: Kit, x: number, y: number, z: number, length: number, vertical = false, slot = 'handles'): void {
  const l = length / 2;
  const reach = 0.028;
  const bar = pipe(vertical ? [[0, -l, reach], [0, l, reach]] : [[-l, 0, reach], [l, 0, reach]], 0.005);
  kit.add(slot, bar, { at: [x, y, z] });
  for (const s of [-1, 1]) {
    const o = s * (l - 0.02);
    kit.add(slot, cylinder(0.004, reach, 0.004), { at: vertical ? [x, y + o, z] : [x + o, y, z], rot: [Math.PI / 2, 0, 0] });
  }
}

export function knob(kit: Kit, x: number, y: number, z: number, slot = 'handles'): void {
  kit.add(slot, cylinder(0.006, 0.016, 0.006), { at: [x, y, z], rot: [Math.PI / 2, 0, 0] });
  kit.add(slot, cylinder(0.013, 0.012, 0.014, 0.004), { at: [x, y, z + 0.014], rot: [Math.PI / 2, 0, 0] });
}

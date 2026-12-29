import type { BufferGeometry, Matrix4 } from 'three';
import { TRIM } from './types';
import { place, type PartBin } from './partBin';
import { rod, softBox } from './moulding';

/** Handles and hinges. `side` is +1/-1: the face of the leaf (facing +z/-z) the piece is mounted on. */

/** Lever on a round rose with a key rose below. `reach` is the direction (+1/-1 in x) the lever points. */
export function addLever(bin: PartBin, x: number, y: number, z: number, side: 1 | -1, reach: 1 | -1, lock = true): void {
  const out = (d: number) => z + side * d;
  bin.add(TRIM.metal, rod(0.026, 0.008, 'z', 28), place(x, y, out(0.004)));
  bin.add(TRIM.metal, rod(0.0095, 0.045, 'z'), place(x, y, out(0.028)));
  bin.add(TRIM.metal, softBox(0.135, 0.02, 0.013, 0.006), place(x + reach * 0.057, y, out(0.052)));
  if (lock) {
    bin.add(TRIM.metal, rod(0.026, 0.006, 'z', 28), place(x, y - 0.085, out(0.003)));
    bin.add('mat.metal.black', softBox(0.005, 0.016, 0.001, 0), place(x, y - 0.087, out(0.0066)));
  }
}

/** Espagnolette handle on the +z face of a window sash, hanging down when closed. `at` is its centre on that face. */
export function addWindowHandle(bin: PartBin, at: Matrix4): void {
  const add = (g: BufferGeometry, y: number, z: number) => bin.add(TRIM.metal, g, at.clone().multiply(place(0, y, z)));
  add(softBox(0.028, 0.07, 0.01, 0.003), 0, 0.005);
  add(rod(0.008, 0.03, 'z'), 0.012, 0.024);
  add(softBox(0.017, 0.12, 0.012, 0.005), -0.042, 0.04);
}

/** Vertical bar pull for sliding panels. */
export function addPull(bin: PartBin, x: number, y: number, z: number, side: 1 | -1, length = 0.4): void {
  const out = (d: number) => z + side * d;
  bin.add(TRIM.metal, rod(0.009, length), place(x, y, out(0.034)));
  for (const s of [-1, 1]) bin.add(TRIM.metal, rod(0.006, 0.034, 'z'), place(x, y + s * (length / 2 - 0.04), out(0.017)));
}

export function addHinges(bin: PartBin, x: number, z: number, height: number): void {
  for (const y of [0.2, height / 2, height - 0.2]) {
    bin.add(TRIM.metal, rod(0.0065, 0.09), place(x, y, z));
    bin.add(TRIM.metal, rod(0.008, 0.006), place(x, y + 0.047, z));
    bin.add(TRIM.metal, rod(0.008, 0.006), place(x, y - 0.047, z));
  }
}

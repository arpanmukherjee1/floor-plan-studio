import type { Rect } from '../../geometry/wallFace';
import type { Opening } from '../../types/model';
import { softBox } from './moulding';
import type { OpeningFrame } from './openingShell';
import { place, Quads, type PartBin } from './partBin';
import { TRIM } from './types';

/** Doors of halls and barns: roller shutters, sectional doors that fold up under the roof, boarded leaves on a rail. */

const STEEL = 'mat.steel.galvanised';
const SLAT = 0.11;
const PANEL = 0.55;
const GUIDE = 0.1;
const LEFT_OPEN = 0.25; // m of curtain that stays visible when raised

export function buildOverheadDoor(bin: PartBin, o: Opening, f: OpeningFrame, roller: boolean): void {
  const inside = f.outside ? -f.outside : 1;
  const [w, h] = [f.width, f.y1];
  const material = o.materialId ?? (roller ? 'mat.steel.grey' : 'mat.steel.white');
  const bottom = o.flipFacing ? h - LEFT_OPEN : 0.01;
  // reveal, so the cut through the cladding is not seen
  for (const s of [-1, 1]) bin.add(STEEL, softBox(0.02, h, f.wallDepth + 0.03, 0), place(s * (w / 2 - 0.01), h / 2, 0));
  bin.add(STEEL, softBox(w, 0.02, f.wallDepth + 0.03, 0), place(0, h - 0.01, 0));
  for (const s of [-1, 1]) bin.add(STEEL, softBox(GUIDE, h + 0.1, 0.07, f.detail ? 0.004 : 0), place(s * (w / 2 - GUIDE / 2 - 0.02), h / 2 + 0.05, inside * (f.wallDepth / 2 - 0.02)));
  const span = w - 2 * GUIDE;
  bin.add(material, roller ? slats(span, bottom, h, f.detail) : panels(span, bottom, h, f.detail));
  bin.add(TRIM.gasket, softBox(span, 0.05, 0.05, 0), place(0, bottom + 0.02, 0));
  const back = inside * (f.wallDepth / 2);
  if (roller) {
    bin.add(STEEL, softBox(w + 0.2, 0.42, 0.42, f.detail ? 0.02 : 0), place(0, h + 0.2, back + inside * 0.21));
    return;
  }
  if (!o.flipFacing && f.detail) windows(bin, span, h);
  // tracks bend inwards under the roof
  const reach = Math.min(h, 3.2);
  for (const s of [-1, 1]) bin.add(STEEL, softBox(0.06, 0.06, reach, 0), place(s * (w / 2 - 0.05), h + 0.25, back + (inside * reach) / 2));
  bin.add(STEEL, softBox(w, 0.06, 0.06, 0), place(0, h + 0.32, back + inside * 0.1));
}

/** Both faces of a curtain made of bands `size` high; `profile` gives its face from bottom to top of a band as [share, z]. */
function curtain(w: number, y0: number, y1: number, size: number, profile: [number, number][]) {
  const q = new Quads();
  for (let y = y1; y > y0 + 1e-3; y -= size)
    for (let i = 0; i + 1 < profile.length; i++) {
      const [a, b] = [profile[i], profile[i + 1]];
      const [ya, yb] = [Math.max(y0, y - size + a[0] * size), Math.max(y0, y - size + b[0] * size)];
      if (yb - ya < 1e-4) continue;
      for (const s of [1, -1]) {
        const x = (s * w) / 2;
        q.quad([-x, ya, s * a[1]], [x, ya, s * a[1]], [x, yb, s * b[1]], [-x, yb, s * b[1]], [[-x, ya], [x, ya], [x, yb], [-x, yb]]);
      }
    }
  return q.build();
}

const slats = (w: number, y0: number, y1: number, detail: boolean) =>
  curtain(w, y0, y1, detail ? SLAT : y1 - y0 + 0.01, detail ? [[0, 0.006], [0.12, 0.012], [0.5, 0.021], [0.88, 0.012], [1, 0.006]] : [[0, 0.015], [1, 0.015]]);

function panels(w: number, y0: number, y1: number, detail: boolean) {
  const size = y1 / Math.max(1, Math.round(y1 / PANEL));
  return curtain(w, y0, y1, detail ? size : y1 - y0 + 0.01, detail ? [[0, 0.012], [0.025, 0.02], [0.47, 0.02], [0.485, 0.014], [0.515, 0.014], [0.53, 0.02], [0.975, 0.02], [1, 0.012]] : [[0, 0.02], [1, 0.02]]);
}

/** A row of small windows at eye height. */
function windows(bin: PartBin, span: number, h: number): void {
  const size = h / Math.max(1, Math.round(h / PANEL));
  const y = (Math.floor(1.5 / size) + 0.5) * size;
  const n = Math.max(1, Math.round(span / 1.1));
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + ((i + 0.5) * span) / n;
    bin.add(TRIM.gasket, softBox(0.66, 0.34, 0.052, 0.01), place(x, y, 0));
    bin.add('mat.steel.anthracite', softBox(0.58, 0.26, 0.056, 0.01), place(x, y, 0));
  }
}

/** Two boarded leaves with braces, hung outside on a rail and pushed half open. */
export function buildBarnDoor(bin: PartBin, o: Opening, f: OpeningFrame): void {
  const side = f.outside || 1;
  const material = o.materialId ?? 'mat.wood.rustic';
  const [w, h] = [f.width, f.y1];
  const clear: Rect = { x0: -w / 2, x1: w / 2, y0: 0, y1: h };
  const z = side * (f.wallDepth / 2 + 0.05);
  for (const s of [-1, 1]) bin.add(material, softBox(0.05, h, f.wallDepth + 0.02, 0, 'y'), place(s * (w / 2 - 0.025), h / 2, 0));
  bin.add(material, softBox(w, 0.05, f.wallDepth + 0.02, 0), place(0, h - 0.025, 0));
  const leaf = w / 2 + 0.05;
  for (const s of [-1, 1]) {
    const x = s * (leaf / 2 + leaf * 0.72);
    const boards = f.detail ? Math.max(3, Math.round(leaf / 0.18)) : 1;
    for (let i = 0; i < boards; i++) bin.add(material, softBox(leaf / boards - (f.detail ? 0.006 : 0), h, 0.03, f.detail ? 0.003 : 0, 'y'), place(x - leaf / 2 + ((i + 0.5) * leaf) / boards, clear.y0 + h / 2 + 0.03, z));
    if (!f.detail) continue;
    const front = z + side * 0.027;
    for (const y of [0.2, h / 2, h - 0.15]) bin.add(material, softBox(leaf - 0.02, 0.14, 0.024, 0.003), place(x, y, front));
    const [dx, dy] = [leaf - 0.2, h / 2 - 0.35];
    for (const y of [0.2, h / 2]) bin.add(material, softBox(Math.hypot(dx, dy), 0.12, 0.022, 0.003), place(x, y + (h / 2 - 0.15) / 2, front).multiply(place(0, 0, 0).makeRotationZ(Math.atan2(dy, dx))));
    for (const k of [-0.35, 0.35]) bin.add('mat.metal.black', softBox(0.05, 0.3, 0.01, 0.002), place(x + k * leaf, h + 0.08, z + side * 0.022));
  }
  bin.add('mat.metal.black', softBox(w * 2.05, 0.06, 0.03, 0.003), place(0, h + 0.18, z));
}

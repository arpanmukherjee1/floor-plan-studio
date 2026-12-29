import type { CustomPart, Vec2 } from '../../types/model';
import { mergeCages, tubeCage } from '../geometry/cageShapes';
import { roundedRect } from '../geometry/profile';
import { TURNED_LEG, bracket, makePart, meshPart } from '../model/partFactory';

const WALNUT = 'mat.wood.walnut';
const OAK = 'mat.wood.oakveneer';
const BLACK = 'mat.metal.black';
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]; // lays an outline on the floor

/** Dining table for six: soft-cornered walnut top on splayed, tapered legs. */
export function table(): CustomPart[] {
  const [w, d, h, t] = [1.9, 0.92, 0.745, 0.028];
  const parts = [
    makePart('extrude', [w, d, t], { name: 'Top', mat: WALNUT, at: [0, h - t / 2, 0], rot: FLAT, bevel: 0.009, profile: roundedRect(w, d, 0.06) }),
    makePart('box', [w - 0.44, 0.075, 0.022], { name: 'Apron front', mat: WALNUT, at: [0, h - t - 0.0375, d / 2 - 0.13], bevel: 0.003 }),
    makePart('box', [w - 0.44, 0.075, 0.022], { name: 'Apron back', mat: WALNUT, at: [0, h - t - 0.0375, -d / 2 + 0.13], bevel: 0.003 }),
    makePart('box', [0.022, 0.075, d - 0.3], { name: 'Apron left', mat: WALNUT, at: [-w / 2 + 0.2, h - t - 0.0375, 0], bevel: 0.003 }),
    makePart('box', [0.022, 0.075, d - 0.3], { name: 'Apron right', mat: WALNUT, at: [w / 2 - 0.2, h - t - 0.0375, 0], bevel: 0.003 }),
  ];
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      parts.push(
        makePart('box', [0.034, h - t + 0.004, 0.034], {
          name: `Leg ${z > 0 ? 'front' : 'back'} ${x > 0 ? 'right' : 'left'}`, mat: WALNUT,
          at: [x * (w / 2 - 0.17), (h - t) / 2, z * (d / 2 - 0.1)], rot: [z * -0.07, 0, x * 0.07], taper: -0.75, bevel: 0.006,
        }),
      );
  return parts;
}

/** Round side table on four turned legs, with a small shelf between them. */
export function sideTable(): CustomPart[] {
  const h = 0.55, top = 0.024, reach = 0.155;
  const legs = [0, 1, 2, 3].map((i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    return makePart('lathe', [0.046, h - top, 0.046], { name: `Leg ${i + 1}`, mat: WALNUT, at: [Math.sin(a) * reach, (h - top) / 2, Math.cos(a) * reach], sub: 3, bevel: 0.0012, profile: TURNED_LEG });
  });
  return [
    makePart('cylinder', [0.5, top, 0.5], { name: 'Top', mat: WALNUT, at: [0, h - top / 2, 0], bevel: 0.009 }),
    makePart('cylinder', [0.37, 0.05, 0.37], { name: 'Apron', mat: WALNUT, at: [0, h - top - 0.025, 0], bevel: 0.003 }),
    makePart('cylinder', [0.4, 0.016, 0.4], { name: 'Lower shelf', mat: WALNUT, at: [0, 0.17, 0], bevel: 0.005 }),
    ...legs,
  ];
}

/** Wall shelf: thick oak board on two forged brackets, with a rail that keeps things from falling. */
export function wallShelf(): CustomPart[] {
  const [w, d, t, y0] = [0.95, 0.23, 0.032, 0.19];
  const x = w / 2 - 0.15;
  return [
    makePart('box', [w, t, d], { name: 'Board', mat: OAK, at: [0, y0 + t / 2, 0], bevel: 0.004 }),
    ...[-1, 1].map((s) => ({ ...bracket(BLACK), name: s < 0 ? 'Bracket left' : 'Bracket right', position: { x: s * x, y: y0 - 0.09, z: -0.015 } })),
    meshPart(tubeCage([[-w / 2 + 0.03, y0 + t, d / 2 - 0.02], [-w / 2 + 0.03, y0 + t + 0.032, d / 2 - 0.02], [-w / 2 + 0.042, y0 + t + 0.045, d / 2 - 0.02], [w / 2 - 0.042, y0 + t + 0.045, d / 2 - 0.02], [w / 2 - 0.03, y0 + t + 0.032, d / 2 - 0.02], [w / 2 - 0.03, y0 + t, d / 2 - 0.02]], 0.0035), { name: 'Rail', mat: BLACK }),
    ...[-1, 1].flatMap((s) => [0.055, 0.145].map((y) => makePart('sphere', [0.009, 0.009, 0.005], { name: 'Screw', mat: 'mat.metal.steel', at: [s * x, y, -d / 2 + 0.022] }))),
  ];
}

/** Open bookcase: black tube frame, five oak shelves. */
export function shelf(): CustomPart[] {
  const [w, d, h] = [0.95, 0.34, 1.86];
  const x = w / 2 - 0.012, z = d / 2 - 0.012, r = 0.011;
  const ladder = (s: number) =>
    mergeCages([
      tubeCage([[s * x, 0.002, z], [s * x, h - 0.05, z], [s * x, h - 0.012, z - 0.012], [s * x, h, z - 0.05], [s * x, h, -z + 0.05], [s * x, h - 0.012, -z + 0.012], [s * x, h - 0.05, -z], [s * x, 0.002, -z]], r),
      tubeCage([[s * x, 0.12, z], [s * x, 0.12, 0], [s * x, 0.12, -z]], r * 0.8),
    ]);
  const levels = [0.14, 0.55, 0.94, 1.31, 1.66];
  const cross = mergeCages([1, -1].map((s) => tubeCage([[-s * x, 0.16, -z - 0.012], [0, 0.88, -z - 0.012], [s * x, 1.6, -z - 0.012]], 0.0045, false, 6)));
  return [
    meshPart(ladder(-1), { name: 'Frame left', mat: BLACK }),
    meshPart(ladder(1), { name: 'Frame right', mat: BLACK }),
    meshPart(cross, { name: 'Cross brace', mat: BLACK }),
    ...levels.map((y, i) => makePart('box', [w - 0.05, 0.026, d - 0.012], { name: `Shelf ${i + 1}`, mat: OAK, at: [0, y, 0], bevel: 0.003 })),
    ...levels.map((y, i) => makePart('box', [w - 0.05, 0.03, 0.012], { name: `Back stop ${i + 1}`, mat: OAK, at: [0, y + 0.028, -d / 2 + 0.014], bevel: 0.002 })),
  ];
}

/** Outline of a reeded panel: half-round ribs along the top edge, flat behind. */
function reeded(ribs: number, depth: number, rib: number): Vec2[] {
  const out: Vec2[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
  const steps = 6, bottom = 1 - (rib * 0.42) / depth;
  for (let i = ribs - 1; i >= 0; i--)
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * Math.PI;
      out.push({ x: (i + 0.5 + Math.cos(a) * 0.46) / ribs, y: bottom + Math.sin(a) * (1 - bottom) });
    }
  return out;
}

/** Sideboard: walnut case, four reeded doors, brass pulls, slim black legs. */
export function cabinet(): CustomPart[] {
  const [w, d, h, y0, t] = [1.6, 0.44, 0.74, 0.17, 0.022];
  const caseH = h - y0;
  const doors = 4, gap = 0.003;
  const dw = (w - 2 * t - gap * (doors + 1)) / doors, dh = caseH - 2 * t - 2 * gap;
  const ribs = Math.round(dw / 0.0215);
  const parts = [
    makePart('box', [w, t, d], { name: 'Top', mat: WALNUT, at: [0, h - t / 2, 0], bevel: 0.003 }),
    makePart('box', [w, t, d], { name: 'Bottom', mat: WALNUT, at: [0, y0 + t / 2, 0], bevel: 0.003 }),
    makePart('box', [t, caseH - 2 * t, d], { name: 'Side left', mat: WALNUT, at: [-w / 2 + t / 2, y0 + caseH / 2, 0], bevel: 0.002 }),
    makePart('box', [t, caseH - 2 * t, d], { name: 'Side right', mat: WALNUT, at: [w / 2 - t / 2, y0 + caseH / 2, 0], bevel: 0.002 }),
    makePart('box', [w - 2 * t, caseH - 2 * t, 0.01], { name: 'Back panel', mat: WALNUT, at: [0, y0 + caseH / 2, -d / 2 + 0.01] }),
  ];
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + t + gap + dw / 2 + i * (dw + gap);
    parts.push(makePart('extrude', [dw, 0.024, dh], { name: `Door ${i + 1}`, mat: WALNUT, at: [x, y0 + caseH / 2, d / 2 - 0.018], rot: [Math.PI / 2, 0, 0], profile: reeded(ribs, 0.024, dw / ribs) }));
    const s = i % 2 ? -1 : 1; // doors open in pairs
    parts.push(makePart('cylinder', [0.009, 0.15, 0.009], { name: `Pull ${i + 1}`, mat: 'mat.metal.brass', at: [x + s * (dw / 2 - 0.024), y0 + caseH / 2 + 0.03, d / 2 + 0.018], bevel: 0.002 }));
    for (const dy of [-0.05, 0.05])
      parts.push(makePart('cylinder', [0.006, 0.02, 0.006], { name: `Pull post ${i + 1}`, mat: 'mat.metal.brass', at: [x + s * (dw / 2 - 0.024), y0 + caseH / 2 + 0.03 + dy, d / 2 + 0.01], rot: [Math.PI / 2, 0, 0] }));
  }
  const [lx, lz] = [w / 2 - 0.13, d / 2 - 0.05];
  for (const s of [-1, 1])
    parts.push(meshPart(
      tubeCage([[s * (lx + 0.02), 0.002, lz + 0.012], [s * lx, y0 - 0.03, lz], [s * lx, y0 - 0.006, lz - 0.025], [s * lx, y0 - 0.006, -lz + 0.025], [s * lx, y0 - 0.03, -lz], [s * (lx + 0.02), 0.002, -lz - 0.012]], 0.0085),
      { name: s < 0 ? 'Legs left' : 'Legs right', mat: BLACK },
    ));
  return parts;
}

import { Shape, Vector3 } from 'three';
import { cushion, pillow, sheet } from './cloth';
import type { Kit, Spec } from './kit';
import { folds, hash, noise } from './noise';
import { box, cylinder, extrude, lathe, pipe, slab, turned } from './shapes';

/** Rugs, curtains, mirrors, art and small things. Main slot: body. */

function rug(kit: Kit, { w, d }: Spec): void {
  const pile = 0.014;
  kit.add('body', sheet(Math.ceil((w - 0.04) / 0.03), Math.ceil((d - 0.04) / 0.03), pile, (u, v) => {
    const [x, z] = [(u - 0.5) * (w - 0.04), (v - 0.5) * (d - 0.04)];
    return new Vector3(x, pile / 2 + 0.002 + folds(x * 3, z * 3) * 0.002, z);
  }));
  // woven binding along the sides, knotted fringe at the ends
  const bind = 0.022;
  for (const s of [-1, 1]) kit.add('border', box(w, 0.01, bind, 0.004), { at: [0, 0.006, s * (d / 2 - bind / 2)] });
  const strands = Math.round(d / 0.016);
  for (let i = 0; i <= strands; i++)
    for (const s of [-1, 1]) {
      const z = (i / strands - 0.5) * (d - 0.02);
      const long = 0.05 + hash(i * 2 + s) * 0.014;
      kit.add('border', box(long, 0.004, 0.006, 0.0015), { at: [s * (w / 2 - 0.02 + long / 2), 0.003, z], rot: [0, (hash(i + s * 40) - 0.5) * 0.45, 0] });
    }
}

/** Rug with a raised lattice of diamonds. */
function latticeRug(kit: Kit, spec: Spec): void {
  rug(kit, spec);
  const [x1, z1] = [spec.w / 2 - 0.09, spec.d / 2 - 0.09];
  const slope = 0.62; // z per x of the diagonals
  const step = 0.44;
  for (const dir of [-1, 1])
    for (let c = -Math.ceil((x1 + z1 / slope) / step) * step; c <= x1 + z1 / slope; c += step) {
      // z = dir * slope * (x - c), cut off at the border
      const from = Math.max(-x1, c - z1 / slope), to = Math.min(x1, c + z1 / slope);
      if (to - from < 0.06) continue;
      const mid = (from + to) / 2;
      const long = (to - from) * Math.hypot(1, slope);
      kit.add('pattern', box(long, 0.006, 0.02, 0.0025), { at: [mid, 0.0165, dir * slope * (mid - c)], rot: [0, -dir * Math.atan(slope), 0] });
    }
}

function roundRug(kit: Kit, { w }: Spec): void {
  const r = w / 2;
  kit.add('body', cylinder(r - 0.015, 0.014, r - 0.02, 0.006, 96));
  kit.add('border', lathe([[r - 0.02, 0], [r - 0.002, 0], [r, 0.004], [r - 0.004, 0.01], [r - 0.02, 0.011]], 96));
}

/** Pair of full-height curtains on a rod, drawn back to the sides. */
function curtains(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 2.4);
  const cover = w * 0.3;
  const waves = Math.max(4, Math.round(cover / 0.11));
  for (const s of [-1, 1]) {
    const x0 = s * (w / 2 - 0.06);
    const g = sheet(waves * 14, 44, 0.004, (u, v) => {
      const y = h - 0.055 - v * (h - 0.065);
      const settle = 0.75 + 0.25 * v; // pleats open a little towards the hem
      const phase = u * waves * Math.PI * 2 + noise(u * 4 + s * 7, v * 1.2) * (0.8 + 1.2 * v);
      const deep = (0.04 + 0.016 * noise(u * waves * 0.9, s * 3)) * settle;
      const x = x0 - s * u * cover * (1 + 0.05 * Math.sin(v * 3)) + Math.sin(phase * 2) * 0.006;
      return new Vector3(x, y, Math.sin(phase) * deep + folds(u * 6 + s * 4, v * 3) * 0.007 * v);
    });
    kit.add('body', g);
  }
  kit.add('handles', pipe([[-w / 2, 0, 0], [w / 2, 0, 0]], 0.011), { at: [0, h - 0.03, 0] });
  kit.pair('handles', turned([[0, -0.03], [0.018, -0.02], [0.022, 0], [0.018, 0.02], [0, 0.03]], 24, 12), { at: [w / 2 + 0.01, h - 0.03, 0], rot: [0, 0, Math.PI / 2] });
  kit.pair('handles', pipe([[0, 0, 0], [0, 0, -0.07]], 0.007), { at: [w / 2 - 0.03, h - 0.03, 0] });
}

/** Leaning full-length mirror. */
function floorMirror(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 1.75);
  const lean = 0.055;
  const f = 0.032;
  const at = (x: number, y: number, z = 0): [number, number, number] => [x, y * Math.cos(lean) + 0.002, 0.02 - y * Math.sin(lean) + z];
  const rot: [number, number, number] = [-lean, 0, 0];
  kit.pair('frame', box(f, h, 0.03, 0.004), { at: at(w / 2 - f / 2, h / 2), rot, grain: 'y' });
  for (const y of [f / 2, h - f / 2]) kit.add('frame', box(w - f * 2, f, 0.03, 0.004), { at: at(0, y), rot });
  kit.add('mat.fixed.mirror', box(w - f * 2 + 0.004, h - f * 2 + 0.004, 0.006, 0.001), { at: at(0, h / 2, 0.003), rot });
  kit.add('mat.fixed.rubber', box(w - f, h - f, 0.006), { at: at(0, h / 2, -0.009), rot });
}

function roundMirror(kit: Kit, { w, d }: Spec): void {
  const r = w / 2;
  const back: [number, number, number] = [Math.PI / 2, 0, 0];
  kit.add('frame', lathe([[r - 0.014, 0], [r, 0], [r, 0.024], [r - 0.003, 0.026], [r - 0.011, 0.026], [r - 0.014, 0.024], [r - 0.014, 0.01]], 96), { at: [0, r, -d / 2], rot: back });
  kit.add('mat.fixed.mirror', cylinder(r - 0.013, 0.006, r - 0.013, 0.001, 96), { at: [0, r, -d / 2 + 0.006], rot: back });
}

/** Framed abstract print: arches and a sun on a paper mount. */
function artPrint(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 0.9);
  const f = 0.018;
  kit.pair('frame', box(f, h, 0.028, 0.002), { at: [w / 2 - f / 2, h / 2, 0], grain: 'y' });
  for (const y of [f / 2, h - f / 2]) kit.add('frame', box(w - f * 2, f, 0.028, 0.002), { at: [0, y, 0] });
  kit.add('mat.fixed.paper', box(w - f * 1.5, h - f * 1.5, 0.004, 0.0005), { at: [0, h / 2, -0.004] });
  const [iw, ih] = [w * 0.68, h * 0.72];
  const paint = (slot: string, shape: Shape, layer: number) => kit.add(slot, extrude(shape, 0.001, 0, 40), { at: [0, h / 2 - ih / 2, -0.0015 + layer * 0.0006] });
  paint('mat.paint.warmwhite', new Shape().moveTo(-iw / 2, 0).lineTo(iw / 2, 0).lineTo(iw / 2, ih).lineTo(-iw / 2, ih) as Shape, 0);
  const sun = new Shape();
  sun.absarc(iw * 0.18, ih * 0.74, iw * 0.17, 0, Math.PI * 2, false);
  paint('art1', sun, 1);
  const arch = (x: number, r: number, height: number) => {
    const s = new Shape().moveTo(x - r, 0).lineTo(x + r, 0).lineTo(x + r, height) as Shape;
    s.absarc(x, height, r, 0, Math.PI, false);
    return s;
  };
  paint('art2', arch(-iw * 0.14, iw * 0.3, ih * 0.38), 2);
  paint('art3', arch(iw * 0.2, iw * 0.24, ih * 0.2), 3);
  paint('mat.paint.warmwhite', arch(-iw * 0.14, iw * 0.17, ih * 0.38), 4);
  paint('art1', arch(-iw * 0.14, iw * 0.08, ih * 0.36), 5);
}

/** Framed landscape: ridges fading into haze. */
function artRidges(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 0.7);
  const f = 0.014;
  kit.pair('frame', box(f, h, 0.034, 0.002), { at: [w / 2 - f / 2, h / 2, 0], grain: 'y' });
  for (const y of [f / 2, h - f / 2]) kit.add('frame', box(w - f * 2, f, 0.034, 0.002), { at: [0, y, 0] });
  const [iw, ih] = [w - f * 2, h - f * 2];
  kit.add('sky', box(iw, ih, 0.004, 0.0005), { at: [0, h / 2, 0.004] });
  const sun = new Shape();
  sun.absarc(iw * 0.2, ih * 0.74, ih * 0.075, 0, Math.PI * 2, false);
  kit.add('mat.paint.white', extrude(sun, 0.001, 0, 40), { at: [0, f, 0.0068] });
  ['ridge1', 'ridge2', 'ridge3', 'ridge4'].forEach((slot, i) => {
    const line = Array.from({ length: 61 }, (_, k) => {
      const t = k / 60;
      const height = 0.58 - i * 0.14 + folds(t * (2.5 + i) + i * 9, i * 3) * 0.16 + noise(t * 22, i) * 0.012;
      return [(t - 0.5) * iw, Math.max(0.03, height) * ih] as const;
    });
    kit.add(slot, extrude([[-iw / 2, 0], [iw / 2, 0], ...line.toReversed()], 0.001, 0), { at: [0, f, 0.0075 + i * 0.0008] });
  });
}

/** Stacked cylinders of wax on a tray. */
function candles(kit: Kit, { w }: Spec): void {
  kit.add('body', cylinder(w / 2, 0.012, w / 2 - 0.003, 0.004, 56));
  for (const [x, z, r, h] of [[-0.2, 0.05, 0.13, 0.5], [0.14, -0.16, 0.13, 0.75], [0.16, 0.2, 0.13, 0.33]] as const) {
    kit.add('mat.fixed.wax', cylinder(r * w, h * w, r * w, 0.006), { at: [x * w, 0.012, z * w] });
    kit.add('mat.fixed.rubber', cylinder(0.0012, 0.012, 0.001, 0.0002, 6), { at: [x * w, 0.012 + h * w, z * w] });
  }
}

/** Shallow bowl. */
function bowl(kit: Kit, { w }: Spec): void {
  const r = w / 2;
  kit.add('body', lathe([[0, 0], [r * 0.4, 0], [r * 0.42, 0.006], [r * 0.8, r * 0.3], [r, r * 0.52], [r - 0.005, r * 0.52 + 0.002], [r * 0.76, r * 0.33], [r * 0.4, 0.018], [0, 0.012]], 64));
}

/** Folded blanket. */
function foldedThrow(kit: Kit, { w, d }: Spec): void {
  for (let i = 0; i < 3; i++)
    kit.add('body', cushion(w - i * 0.008, 0.036, d - i * 0.006, { radius: 0.017, crown: 0.004, wrinkle: 0.005, seed: i + 2 }), { at: [0, 0.019 + i * 0.034, 0] });
}

function scatterPillow(kit: Kit, { w, d }: Spec): void {
  kit.add('body', pillow(w, 0.17, d, 4), { at: [0, d / 2 - 0.02, 0], rot: [Math.PI / 2 - 0.25, 0, 0] });
}

/** Simple fireplace: stone surround, dark firebox, logs. */
function fireplace(kit: Kit, { w, d }: Spec): void {
  const h = 1.15;
  const [ow, oh] = [w * 0.56, 0.68];
  const side = (w - 0.12 - ow) / 2;
  kit.add('body', box(w, 0.05, d, 0.005), { at: [0, h - 0.025, 0] });
  kit.pair('body', box(side, h - 0.05, d - 0.05, 0.004), { at: [ow / 2 + side / 2, (h - 0.05) / 2, -0.025], grain: 'y' });
  kit.add('body', box(ow + 0.002, h - 0.05 - oh - 0.06, d - 0.05, 0.004), { at: [0, (h - 0.05 + oh + 0.06) / 2, -0.025] });
  kit.add('mat.stone.slate', slab(w, d, 0.06, 0.003), { at: [0, 0.03, 0] });
  kit.add('mat.fixed.rubber', box(ow, oh, 0.02), { at: [0, 0.06 + oh / 2, -d / 2 + 0.02] });
  kit.add('mat.fixed.rubber', box(ow, 0.012, d - 0.07), { at: [0, 0.066, -0.03] });
  for (const [x, y, z, turn] of [[-0.06, 0.115, 0.0, 0.2], [0.05, 0.115, -0.07, -0.15], [0, 0.19, -0.03, 0.5]] as const)
    kit.add('mat.fixed.bark', cylinder(0.042, ow * 0.55, 0.038, 0.004, 16), { at: [x - Math.cos(turn) * ow * 0.3, y, z + Math.sin(turn) * ow * 0.3], rot: [0, turn, -Math.PI / 2], grain: 'y' });
}

export const decorBuilders = { rug, latticeRug, artRidges, roundRug, curtains, floorMirror, roundMirror, artPrint, candles, bowl, foldedThrow, scatterPillow, fireplace };

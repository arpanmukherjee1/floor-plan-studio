import { barHandle, carcass, front } from './joinery';
import type { Kit, Spec } from './kit';
import { SphereGeometry } from 'three';
import { box, cylinder, extrude, lathe, loft, pipe, ring, roundedRect, slab, slabWithHole, taper, turned } from './shapes';

/**
 * Fitted kitchen, 0.9 m worktop height. Slots: body (doors and sides), top, handles; appliances have
 * body (metal) and fixed dark glass.
 */

const TOP = 0.9;
const TOP_T = 0.03;
const PLINTH = 0.1;
const DARK = 'mat.fixed.darkglass';

function plinth(kit: Kit, w: number, d: number, inset = 0.05): void {
  kit.add('mat.fixed.rubber', box(w - 0.004, PLINTH, d - inset), { at: [0, PLINTH / 2, -inset / 2] });
}

/** Row of door and drawer units; every third unit is a drawer stack. `well` leaves the top that deep hollow, for a sink. */
function baseUnits(kit: Kit, w: number, d: number, { drawers = 1, z = 0, well = 0 }: { drawers?: number; z?: number; well?: number } = {}): void {
  const h = TOP - TOP_T - PLINTH;
  const units = Math.max(1, Math.round(w / 0.6));
  const uw = w / units;
  const side = well ? 0.018 : 0; // a hollow cabinet needs its own sides and back
  carcass(kit, 'body', w - side * 2, h - well, d, PLINTH, 0, z);
  if (well) {
    kit.pair('body', box(side, h, d - 0.018, 0.0015), { at: [w / 2 - side / 2, PLINTH + h / 2, z - 0.009], grain: 'y' });
    kit.add('body', box(w - side * 2, well, side, 0.0015), { at: [0, TOP - TOP_T - well / 2, z - d / 2 + side / 2], grain: 'y' });
  }
  for (let i = 0; i < units; i++) {
    const x = -w / 2 + uw * (i + 0.5);
    const face = z + d / 2;
    if (i % 3 === drawers % 3) {
      let y = PLINTH + h;
      for (const f of [0.22, 0.39, 0.39]) {
        const fh = h * f;
        front(kit, 'body', { x, y: y - fh / 2, w: uw, h: fh, z: face }, 'x');
        barHandle(kit, x, y - 0.045, face, Math.min(0.32, uw * 0.6));
        y -= fh;
      }
    } else {
      front(kit, 'body', { x, y: PLINTH + h / 2, w: uw, h, z: face });
      barHandle(kit, x + (i % 2 ? -1 : 1) * (uw / 2 - 0.045), TOP - TOP_T - 0.16, face, 0.2, true);
    }
  }
}

function counter(kit: Kit, { w, d }: Spec): void {
  plinth(kit, w, d);
  baseUnits(kit, w, d - 0.02, { z: -0.01 });
  kit.add('top', slab(w, d + 0.01, TOP_T, 0.003, 0.002), { at: [0, TOP - TOP_T / 2, 0.005] });
}

/** Tall curved kitchen tap, base at the origin, spout towards +Z. */
export function tap(kit: Kit, slot: string, x: number, y: number, z: number, height = 0.34, reach = 0.2): void {
  const r = 0.011;
  kit.add(slot, cylinder(0.025, 0.012, 0.024, 0.003), { at: [x, y, z] });
  kit.add(slot, cylinder(0.017, 0.09, 0.016, 0.003), { at: [x, y, z] });
  kit.add(slot, pipe([[0, 0.05, 0], [0, height, 0], [0, height, reach], [0, height * 0.66, reach]], r, reach * 0.48), { at: [x, y, z] });
  kit.add(slot, cylinder(r + 0.002, 0.03, r + 0.002), { at: [x, y + height * 0.62, z + reach] });
  kit.add(slot, pipe([[0, 0, 0], [0.055, 0.012, 0]], 0.0055), { at: [x + 0.012, y + 0.055, z] });
}

function sinkCounter(kit: Kit, { w, d }: Spec): void {
  plinth(kit, w, d);
  baseUnits(kit, w, d - 0.02, { drawers: 2, z: -0.01, well: 0.22 });
  const [bw, bd] = [Math.min(0.54, w - 0.14), 0.4]; // the bowl itself hides the hollow cabinet
  const x = w > 1 ? -w / 2 + 0.6 + (w > 1.5 ? 0.3 : 0) : 0;
  kit.add('top', slabWithHole(w, d + 0.01, TOP_T, [x, 0.02, bw, bd]), { at: [0, TOP - TOP_T / 2, 0.005] });
  basin(kit, 'sink', x, TOP - 0.012, 0.025, bw + 0.008, bd + 0.008, 0.2);
  kit.add('sink', cylinder(0.042, 0.004, 0.04), { at: [x, TOP - 0.21, 0.025] });
  tap(kit, 'handles', x, TOP, -0.225);
}

/** Undermount bowl: only the inside and rim are ever seen. */
function basin(kit: Kit, slot: string, x: number, y: number, z: number, w: number, d: number, depth: number): void {
  const inside = [
    ring(w, d, 0, 14),
    ring(w - 0.006, d - 0.006, -0.01, 14),
    ring(w - 0.012, d - 0.012, -depth + 0.04, 12),
    ring(w - 0.03, d - 0.03, -depth + 0.012, 10),
    ring(w - 0.08, d - 0.08, -depth, 8),
  ];
  kit.add(slot, loft(inside, false, true), { at: [x, y, z] });
}

function island(kit: Kit, { w, d }: Spec): void {
  const end = 0.04;
  const cabinet = Math.min(0.62, d - 0.02);
  const z = -d / 2 + cabinet / 2 + 0.01;
  kit.add('mat.fixed.rubber', box(w - end * 2, PLINTH, cabinet - 0.1), { at: [0, PLINTH / 2, z] });
  baseUnits(kit, w - end * 2, cabinet, { z });
  kit.add('top', slab(w, d, end, 0.004, 0.003), { at: [0, TOP - end / 2, 0] });
  kit.pair('top', box(end, TOP - end, d, 0.003), { at: [w / 2 - end / 2, (TOP - end) / 2, 0], grain: 'y' });
}

function wallCabinet(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.72);
  carcass(kit, 'body', w, h, d, 0);
  const doors = Math.max(1, Math.round(w / 0.45));
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    front(kit, 'body', { x, y: h / 2, w: dw, h, z: d / 2 });
    barHandle(kit, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.04), 0.14, d / 2, 0.16, true);
  }
  kit.add('mat.fixed.led', box(w - 0.08, 0.006, 0.014, 0.001), { at: [0, -0.002, d / 2 - 0.08] });
}

const TRIM = 'mat.metal.steel';

function ovenHandle(kit: Kit, x: number, y: number, z: number, w: number): void {
  kit.add(TRIM, pipe([[-w * 0.4, 0, 0], [-w * 0.4, 0, 0.045], [w * 0.4, 0, 0.045], [w * 0.4, 0, 0]], 0.008, 0.02), { at: [x, y, z] });
}

/** Oven front, centred: dark glass, steel rail, clock. */
function ovenFront(kit: Kit, x: number, y: number, z: number, w: number, h: number): void {
  kit.add(DARK, box(w, h, 0.022, 0.003), { at: [x, y, z] });
  ovenHandle(kit, x, y + h * 0.27, z + 0.01, w);
  kit.add(TRIM, box(w, 0.004, 0.0235, 0.001), { at: [x, y + h * 0.35, z] });
  kit.add('mat.fixed.led', box(0.07, 0.014, 0.001, 0.0002), { at: [x, y + h * 0.43, z + 0.0115] });
  for (const s of [-1, 1]) kit.add(TRIM, cylinder(0.018, 0.022, 0.016, 0.003), { at: [x + s * w * 0.32, y + h * 0.42, z + 0.01], rot: [Math.PI / 2, 0, 0] });
}

function tallOvenUnit(kit: Kit, { w, d }: Spec): void {
  const h = 2.2;
  plinth(kit, w, d);
  carcass(kit, 'body', w, h - PLINTH, d, PLINTH);
  const z = d / 2;
  front(kit, 'body', { x: 0, y: 0.42, w, h: 0.64, z });
  barHandle(kit, 0, 0.68, z, 0.3);
  ovenFront(kit, 0, 1.04, z - 0.01, w - 0.012, 0.59);
  kit.add(DARK, box(w - 0.012, 0.37, 0.022, 0.003), { at: [0, 1.53, z - 0.01] });
  ovenHandle(kit, 0, 1.66, z, w);
  front(kit, 'body', { x: 0, y: 1.96, w, h: 0.48, z });
  barHandle(kit, 0, 1.78, z, 0.3);
}

/** Freestanding cooker with a glass hob. */
function cooker(kit: Kit, { w, d }: Spec): void {
  plinth(kit, w, d);
  carcass(kit, 'body', w, 0.78, d, PLINTH);
  const z = d / 2;
  kit.add('body', box(w - 0.004, 0.09, 0.024, 0.003), { at: [0, 0.83, z - 0.009] });
  for (const s of [-2, -1, 1, 2]) kit.add('handles', cylinder(0.019, 0.026, 0.017, 0.004), { at: [s * w * 0.19, 0.83, z + 0.002], rot: [Math.PI / 2, 0, 0] });
  kit.add('mat.fixed.darkglass', box(0.08, 0.03, 0.002, 0.0005), { at: [0, 0.83, z + 0.0035] });
  kit.add(DARK, box(w - 0.008, 0.52, 0.024, 0.003), { at: [0, 0.52, z - 0.009] });
  kit.add('body', box(w - 0.004, 0.1, 0.024, 0.003), { at: [0, 0.2, z - 0.009] });
  kit.add('handles', pipe([[-w * 0.4, 0, 0], [-w * 0.4, 0, 0.045], [w * 0.4, 0, 0.045], [w * 0.4, 0, 0]], 0.008, 0.02), { at: [0, 0.735, z] });
  hob(kit, 0, 0.882, 0, w, d);
}

/** Glass hob with printed rings, underside at y. */
function hob(kit: Kit, x: number, y: number, z: number, w: number, d: number): void {
  kit.add(DARK, slab(w, d, 0.008, 0.008, 0.002), { at: [x, y + 0.004, z] });
  for (const [ox, oz, r] of [[-0.24, 0.18, 0.09], [0.24, 0.18, 0.075], [-0.24, -0.2, 0.075], [0.24, -0.2, 0.1]] as const)
    for (const k of [1, 0.55])
      kit.add('mat.metal.steel', lathe([[r * k - 0.0015, 0], [r * k - 0.0015, 0.0003], [r * k, 0.0003], [r * k, 0]], 48), { at: [x + ox * w, y + 0.008, z + oz * d] });
}

function hobCounter(kit: Kit, { w, d }: Spec): void {
  plinth(kit, w, d);
  const h = TOP - TOP_T - PLINTH;
  carcass(kit, 'body', w, h, d - 0.02, PLINTH, 0, -0.01);
  const z = d / 2 - 0.02;
  const side = (w - 0.6) / 2;
  ovenFront(kit, 0, PLINTH + h - 0.3, z - 0.01, 0.594, 0.59);
  front(kit, 'body', { x: 0, y: PLINTH + (h - 0.6) / 2, w: 0.6, h: h - 0.6, z });
  if (side > 0.1)
    for (const s of [-1, 1]) {
      front(kit, 'body', { x: s * (0.3 + side / 2), y: PLINTH + h / 2, w: side, h, z });
      barHandle(kit, s * (0.3 + side - 0.045), TOP - TOP_T - 0.16, z, 0.2, true);
    }
  kit.add('top', slab(w, d + 0.01, TOP_T, 0.003, 0.002), { at: [0, TOP - TOP_T / 2, 0.005] });
  hob(kit, 0, TOP, 0.01, 0.58, 0.5);
}

/** Chimney extractor, underside at y = 0. */
function hood(kit: Kit, { w, d }: Spec): void {
  kit.add('body', box(w, 0.05, d, 0.004), { at: [0, 0.025, 0] });
  kit.add('body', box(0.28, 0.75, 0.26, 0.004), { at: [0, 0.42, -d / 2 + 0.13] });
  kit.add(DARK, box(w * 0.5, 0.012, 0.004, 0.001), { at: [0, 0.026, d / 2] });
  kit.pair('mat.fixed.led', cylinder(0.03, 0.004, 0.03, 0.001), { at: [w * 0.28, -0.002, d * 0.12] });
  kit.add('mat.metal.steel', box(w - 0.06, 0.004, d - 0.08, 0.001), { at: [0, 0, 0] });
}

function fridge(kit: Kit, { w, d }: Spec): void {
  const h = 1.85;
  const split = 0.66; // freezer drawer below, fridge door above
  const body = d - 0.06;
  kit.add('mat.fixed.rubber', box(w - 0.04, 0.05, body - 0.06), { at: [0, 0.025, -0.04] });
  kit.add('mat.fixed.greyplastic', box(w - 0.004, h - 0.05, body, 0.004), { at: [0, 0.05 + (h - 0.05) / 2, -0.03] });
  const z = d / 2 - 0.028;
  kit.add('body', box(w, split - 0.055, 0.052, 0.008), { at: [0, 0.05 + (split - 0.055) / 2, z], grain: 'y' });
  kit.add('body', box(w, h - split - 0.004, 0.052, 0.008), { at: [0, split + 0.004 + (h - split) / 2 - 0.002, z], grain: 'y' });
  const grip = (y0: number, y1: number) => pipe([[0, y0, 0], [0, y0, 0.045], [0, y1, 0.045], [0, y1, 0]], 0.009, 0.02);
  kit.add('handles', grip(split + 0.06, split + 0.7), { at: [-w / 2 + 0.06, 0, d / 2 - 0.004] });
  kit.add('handles', pipe([[-w * 0.36, 0, 0], [-w * 0.36, 0, 0.045], [w * 0.36, 0, 0.045], [w * 0.36, 0, 0]], 0.009, 0.02), { at: [0, split - 0.07, d / 2 - 0.004] });
  kit.add(DARK, box(0.1, 0.03, 0.001, 0.0003), { at: [0.0, h - 0.22, d / 2 - 0.0015] });
}

function dishwasher(kit: Kit, { w, d }: Spec): void {
  const h = 0.85;
  plinth(kit, w, d);
  kit.add('mat.fixed.greyplastic', box(w - 0.004, h - PLINTH, d - 0.03, 0.003), { at: [0, PLINTH + (h - PLINTH) / 2, -0.015] });
  kit.add('body', box(w, 0.018, d, 0.004), { at: [0, h - 0.009, 0] });
  const z = d / 2 - 0.013;
  kit.add('body', box(w - 0.004, 0.59, 0.026, 0.004), { at: [0, PLINTH + 0.3, z] });
  kit.add(DARK, box(w - 0.004, 0.115, 0.026, 0.004), { at: [0, h - 0.018 - 0.062, z] });
  kit.add('handles', pipe([[-w * 0.4, 0, 0], [-w * 0.4, 0, 0.04], [w * 0.4, 0, 0.04], [w * 0.4, 0, 0]], 0.007, 0.018), { at: [0, 0.645, d / 2] });
  kit.add('mat.fixed.led', box(0.05, 0.012, 0.001, 0.0002), { at: [w * 0.32, h - 0.08, d / 2 + 0.0004] });
}

function washingMachine(kit: Kit, { w, d }: Spec): void {
  const h = 0.85;
  kit.add('body', box(w, h - 0.015, d - 0.02, 0.012), { at: [0, 0.015 + (h - 0.015) / 2, -0.01] });
  const z = d / 2 - 0.02;
  const y = 0.42;
  const tilt: [number, number, number] = [Math.PI / 2, 0, 0];
  kit.add('handles', lathe([[0.145, 0], [0.172, 0.004], [0.178, 0.018], [0.165, 0.032], [0.142, 0.034], [0.128, 0.01]], 64), { at: [0, y, z], rot: tilt });
  kit.add(DARK, lathe([[0.0001, 0.03], [0.05, 0.029], [0.1, 0.024], [0.143, 0.012]].toReversed() as [number, number][], 64), { at: [0, y, z], rot: tilt });
  kit.add(DARK, box(0.2, 0.05, 0.003, 0.001), { at: [w * 0.17, h - 0.075, z + 0.0005] });
  kit.add('handles', cylinder(0.03, 0.025, 0.027, 0.004), { at: [-w * 0.1, h - 0.075, z], rot: tilt });
  kit.add('mat.fixed.greyplastic', box(0.16, 0.055, 0.002, 0.0008), { at: [-w * 0.33, h - 0.075, z + 0.0005] });
  kit.add('mat.fixed.led', box(0.04, 0.012, 0.001, 0.0002), { at: [w * 0.17, h - 0.075, z + 0.0022] });
}

/** Single base cabinet with its own top. */
function baseCabinet(kit: Kit, { w, d }: Spec): void {
  counter(kit, { w, d, num: (_, f) => f });
}

/** Two boards leaning on the wall, a crock of wooden spoons and an oil bottle. Slots: body (boards), crock. */
function chefCorner(kit: Kit, { w, d }: Spec): void {
  for (const [x, bw, bh, z, lean] of [[-w * 0.2, 0.26, 0.38, 0, 0.13], [-w * 0.08, 0.2, 0.28, 0.035, 0.19]] as const)
    kit.add('body', extrude(roundedRect(bw, bh, 0.03), 0.018, 0.004), { at: [x, bh / 2 + 0.001, -d / 2 + 0.05 + z], rot: [-lean, 0, 0], grain: 'y' });
  const cx = w * 0.2;
  kit.add('crock', lathe([[0, 0], [0.05, 0], [0.054, 0.004], [0.054, 0.14], [0.051, 0.143], [0.048, 0.14], [0.048, 0.01], [0, 0.01]], 40), { at: [cx, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    const [tx, tz] = [Math.cos(a) * 0.075, Math.sin(a) * 0.06];
    kit.add('body', pipe([[cx - tx * 0.3, 0.015, -tz * 0.3], [cx + tx, 0.27 + i * 0.012, tz]], 0.005, 0.01, 8), { grain: 'y' });
    kit.add('body', taper(new SphereGeometry(0.024, 16, 12), 0.7), { at: [cx + tx * 1.08, 0.29 + i * 0.012, tz * 1.08] });
  }
  kit.add('mat.lacquer.green', turned([[0, 0], [0.028, 0], [0.031, 0.01], [0.031, 0.13], [0.012, 0.19], [0.011, 0.24], [0, 0.241]], 32), { at: [w * 0.41, 0, 0.02] });
}

/** Wall panel behind a worktop, bottom at the worktop. Slot: body. */
function splashback(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.55);
  kit.add('body', box(w, h, d, 0.001), { at: [0, h / 2, 0] });
}

export const kitchenBuilders = { chefCorner, splashback,
  counter, sinkCounter, island, wallCabinet, tallOvenUnit, cooker, hobCounter, hood, fridge, dishwasher, washingMachine, baseCabinet,
};

import type { Kit, Spec } from './kit';
import { SphereGeometry } from 'three';
import { cylinder, curvedPipe, box, lathe, pipe, turned } from './shapes';

/**
 * Lamps. Slots: body (metal or ceramic), shade. Bulbs and inner shades glow by themselves; the light they
 * cast is the `fixture` on the catalog entry, rendered by render3d/lighting.
 */

const BULB = 'mat.fixed.bulb';

const bulb = (r = 0.03) => new SphereGeometry(r, 24, 16);

/** Open drum shade, bottom at y = 0: cloth outside, glowing lining inside, metal rims. */
function drum(kit: Kit, rBottom: number, rTop: number, h: number, x: number, y: number, z = 0): void {
  const t = 0.002;
  kit.add('shade', lathe([[rBottom, 0], [rTop, h], [rTop - t, h], [rBottom - t, 0], [rBottom, 0]], 64), { at: [x, y, z] });
  for (const [r, yy] of [[rBottom, 0], [rTop, h]] as const)
    kit.add('body', lathe([[r - 0.003, -0.002], [r + 0.0015, -0.002], [r + 0.0015, 0.002], [r - 0.003, 0.002]], 64), { at: [x, y + yy, z] });
  for (const a of [0, 1, 2]) {
    const t2 = (a / 3) * Math.PI * 2;
    kit.add('body', pipe([[0, 0, 0], [Math.cos(t2) * (rTop - 0.002), 0, Math.sin(t2) * (rTop - 0.002)]], 0.002), { at: [x, y + h - 0.03, z] });
  }
}

function floorLamp(kit: Kit, { w }: Spec): void {
  kit.add('body', cylinder(0.14, 0.022, 0.138, 0.005, 48));
  kit.add('body', cylinder(0.01, 1.4, 0.01), { at: [0, 0.02, 0] });
  kit.add('body', cylinder(0.018, 0.06, 0.016), { at: [0, 1.32, 0] });
  kit.add(BULB, bulb(0.032), { at: [0, 1.43, 0] });
  drum(kit, w / 2, w / 2 - 0.035, 0.27, 0, 1.3);
}

/** Arc lamp: marble block, sweeping stem, metal dome over the sofa. */
function arcLamp(kit: Kit, { w }: Spec): void {
  const x0 = -w / 2 + 0.15;
  kit.add('base', cylinder(0.15, 0.09, 0.148, 0.006, 56), { at: [x0, 0, 0] });
  const end = w / 2 - 0.17;
  kit.add('body', curvedPipe([[x0, 0.08, 0], [x0 - 0.02, 0.8, 0], [x0 + 0.1, 1.5, 0], [x0 + 0.42, 1.93, 0], [(x0 + end) / 2 + 0.1, 2.06, 0], [end - 0.12, 1.98, 0], [end, 1.86, 0]], 0.011));
  dome(kit, 0.17, 0.15, end, 1.7, 0);
}

/** Metal dome shade, rim at y, lit inside. */
function dome(kit: Kit, r: number, h: number, x: number, y: number, z: number): void {
  const profile = (o: number) => Array.from({ length: 13 }, (_, i) => {
    const a = (i / 12) * (Math.PI / 2);
    return [Math.max(0.02, (r - o) * Math.cos(a)), (h - o) * Math.sin(a)] as [number, number];
  });
  kit.add('body', lathe([...profile(0), [0.018, h + 0.03], [0.001, h + 0.032]], 64), { at: [x, y, z] });
  kit.add('mat.fixed.shadeinner', lathe([[r, 0], ...profile(0.002)].toReversed() as [number, number][], 64), { at: [x, y, z] });
  kit.add(BULB, bulb(0.035), { at: [x, y + h * 0.4, z] });
}

function domePendant(kit: Kit, { w, num }: Spec): void {
  const drop = num('drop', 0.9);
  const h = w * 0.55;
  kit.add('body', cylinder(0.05, 0.022, 0.05, 0.004), { at: [0, drop - 0.022, 0] });
  kit.add('mat.fixed.rubber', cylinder(0.0025, drop - h, 0.0025, 0.0005, 8), { at: [0, h, 0] });
  dome(kit, w / 2, h, 0, 0, 0);
}

/** Slim LED bar on two wires. */
function linearPendant(kit: Kit, { w, num }: Spec): void {
  const drop = num('drop', 0.95);
  kit.add('body', box(w, 0.034, 0.022, 0.003), { at: [0, 0.025, 0] });
  kit.add('mat.fixed.led', box(w - 0.02, 0.01, 0.016, 0.002), { at: [0, 0.006, 0] });
  kit.pair('mat.metal.steel', cylinder(0.0012, drop - 0.06, 0.0012, 0.0002, 6), { at: [w * 0.4, 0.042, 0] });
  kit.add('body', box(w * 0.86, 0.022, 0.05, 0.004), { at: [0, drop - 0.011, 0] });
}

function tableLamp(kit: Kit, { w }: Spec): void {
  const r = w * 0.26;
  kit.add('base', turned([[0, 0], [r * 0.7, 0], [r * 0.78, 0.008], [r, 0.09], [r * 0.82, 0.19], [r * 0.34, 0.26], [r * 0.2, 0.285], [0, 0.288]], 56));
  kit.add('body', cylinder(0.008, 0.1, 0.008), { at: [0, 0.28, 0] });
  kit.add(BULB, bulb(0.028), { at: [0, 0.4, 0] });
  drum(kit, w / 2, w / 2 - 0.045, 0.2, 0, 0.31);
}

/** Up-and-down wall light, back at the wall. */
function sconce(kit: Kit, { w, d }: Spec): void {
  const r = w / 2;
  const z = d / 2 - r;
  const h = 0.24;
  kit.add('body', lathe([[r - 0.004, 0], [r, 0.001], [r, h - 0.001], [r - 0.004, h], [r - 0.004, h - 0.05], [0, h - 0.05]], 40), { at: [0, 0, z] });
  kit.add('body', lathe([[0, 0.05], [r - 0.004, 0.05], [r - 0.004, 0]], 40), { at: [0, 0, z] });
  for (const y of [0.047, h - 0.049]) kit.add(BULB, cylinder(r - 0.008, 0.003, r - 0.008, 0.001), { at: [0, y, z] });
  kit.add('body', box(0.05, 0.09, d - r * 2 + 0.02, 0.003), { at: [0, h / 2, -d / 2 + (d - r * 2 + 0.02) / 2] });
}

/** Recessed ceiling spot: trim ring and a glowing lens. */
function downlight(kit: Kit, { w }: Spec): void {
  const r = w / 2;
  kit.add('body', lathe([[r * 0.7, 0.012], [r * 0.74, 0.001], [r * 0.95, 0], [r, 0.003], [r, 0.008]], 48));
  kit.add('mat.fixed.led', cylinder(r * 0.72, 0.004, r * 0.72, 0.001, 40), { at: [0, 0.006, 0] });
}

/** Rail with three adjustable spots. */
function trackLight(kit: Kit, { w }: Spec): void {
  const top = 0.17;
  kit.add('body', box(w, 0.022, 0.034, 0.002), { at: [0, top - 0.011, 0] });
  for (const i of [-1, 0, 1]) {
    const x = i * w * 0.34;
    const aim: [number, number, number] = [0.35, 0, i * 0.3];
    kit.add('body', cylinder(0.006, 0.05, 0.006), { at: [x, top - 0.07, 0] });
    kit.add('body', lathe([[0.024, 0], [0.028, 0.001], [0.028, 0.099], [0.025, 0.1], [0, 0.1]], 32), { at: [x, 0.02, 0.03], rot: aim });
    kit.add('mat.fixed.led', cylinder(0.024, 0.004, 0.024, 0.001), { at: [x, 0.024, 0.031], rot: aim });
  }
}

export const lightingBuilders = { floorLamp, arcLamp, domePendant, linearPendant, tableLamp, sconce, downlight, trackLight };

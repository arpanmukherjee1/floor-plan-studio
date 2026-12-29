import type { Kit, Spec } from './kit';
import { box, cylinder, pipe, slab, taper } from './shapes';

/** Tables. Slots: body (top), legs. */

function diningTable(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.75);
  const t = 0.034;
  kit.add('body', slab(w, d, t, 0.03, 0.008), { at: [0, h - t / 2, 0] });
  const [x, z] = [w / 2 - 0.13, d / 2 - 0.12];
  kit.add('legs', box(x * 2, 0.07, 0.022), { at: [0, h - t - 0.035, z - 0.01] });
  kit.add('legs', box(x * 2, 0.07, 0.022), { at: [0, h - t - 0.035, -z + 0.01] });
  kit.pair('legs', box(0.022, 0.07, z * 2, 0.003), { at: [x - 0.01, h - t - 0.035, 0], grain: 'z' });
  kit.corners('legs', taper(box(0.068, h - t, 0.068, 0.01), 0.56), { at: [x + 0.01, (h - t) / 2, z + 0.005], rot: [-0.07, 0, 0.07], grain: 'y' });
}

/** Slim top and lower shelf in a metal frame. */
function consoleTable(kit: Kit, { w, d }: Spec): void {
  const h = 0.8;
  kit.add('body', slab(w, d, 0.026, 0.006), { at: [0, h - 0.013, 0] });
  kit.add('body', slab(w - 0.06, d - 0.05, 0.02, 0.004), { at: [0, 0.2, 0] });
  const s = 0.018;
  kit.corners('legs', box(s, h - 0.026, s, 0.002), { at: [w / 2 - 0.02, (h - 0.026) / 2, d / 2 - 0.02] });
  for (const y of [0.18, h - 0.035]) {
    kit.pair('legs', box(s, s, d - 0.05, 0.002), { at: [w / 2 - 0.02, y, 0] });
    kit.add('legs', box(w - 0.05, s, s, 0.002), { at: [0, y, d / 2 - 0.02] });
    kit.add('legs', box(w - 0.05, s, s, 0.002), { at: [0, y, -d / 2 + 0.02] });
  }
}

/** Small round pedestal table. */
function pedestalTable(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 0.55);
  kit.add('body', cylinder(w / 2, 0.02, w / 2, 0.006, 64), { at: [0, h - 0.02, 0] });
  kit.add('legs', cylinder(0.014, h - 0.03, 0.014), { at: [0, 0.01, 0] });
  kit.add('legs', cylinder(0.05, 0.008, 0.05), { at: [0, h - 0.028, 0] });
  kit.add('legs', cylinder(w * 0.32, 0.014, w * 0.31, 0.004, 48));
}

/** Two nested coffee tables with bent-tube legs. */
function nestingTables(kit: Kit, { w, d }: Spec): void {
  const one = (r: number, h: number, x: number, z: number) => {
    kit.add('body', cylinder(r, 0.024, r, 0.008, 72), { at: [x, h - 0.024, z] });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      const p = (k: number, y: number, da: number) => [x + Math.cos(a + da) * r * k, y, z + Math.sin(a + da) * r * k] as const;
      kit.add('legs', pipe([p(0.8, h - 0.024, -0.32), p(0.88, 0.008, -0.32), p(0.88, 0.008, 0.32), p(0.8, h - 0.024, 0.32)], 0.008, 0.03));
    }
  };
  const big = Math.min(d, w * 0.68) / 2;
  one(big, 0.4, -w / 2 + big, 0);
  one(w * 0.22, 0.32, w / 2 - w * 0.22, d * 0.12);
}

export const tableBuilders = { diningTable, consoleTable, pedestalTable, nestingTables };

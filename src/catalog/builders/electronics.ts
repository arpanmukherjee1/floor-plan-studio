import type { Kit, Spec } from './kit';
import { box, cylinder, extrude, slab } from './shapes';

/** Screens and speakers. Slots: body (casing); screens are fixed dark glass. */

const SCREEN = 'mat.fixed.screen';

/** 16:9 panel, 25 mm deep, bottom edge at y. */
function panel(kit: Kit, w: number, y: number, z = 0): number {
  const h = (w * 9) / 16 + 0.012;
  kit.add('body', box(w, h, 0.012, 0.003), { at: [0, y + h / 2, z] });
  kit.add('body', box(w * 0.7, h * 0.55, 0.03, 0.012), { at: [0, y + h * 0.36, z - 0.018] });
  kit.add(SCREEN, box(w - 0.008, h - 0.012, 0.002, 0.0005), { at: [0, y + h / 2 + 0.002, z + 0.0062] });
  return h;
}

function tv(kit: Kit, { w }: Spec): void {
  panel(kit, w, 0.07);
  for (const s of [-1, 1]) {
    const foot = extrude([[-0.12, 0], [-0.105, 0], [0, 0.066], [0.105, 0], [0.12, 0], [0.01, 0.078], [-0.01, 0.078]], 0.018, 0.002);
    kit.add('body', foot, { at: [s * w * 0.36, 0, 0], rot: [0, Math.PI / 2, 0] });
  }
}

function wallTv(kit: Kit, { w }: Spec): void {
  const h = panel(kit, w, 0, 0.012);
  kit.add('mat.fixed.rubber', box(0.3, 0.25, 0.02), { at: [0, h * 0.45, -0.02] });
}

function monitor(kit: Kit, { w }: Spec): void {
  panel(kit, w, 0.13);
  kit.add('legs', slab(0.24, 0.19, 0.008, 0.02, 0.002), { at: [0, 0.004, -0.02] });
  kit.add('legs', box(0.045, 0.3, 0.012, 0.004), { at: [0, 0.15, -0.045], rot: [0.06, 0, 0] });
}

function laptop(kit: Kit, { w, d }: Spec): void {
  const depth = Math.min(d, w * 0.7);
  kit.add('body', slab(w, depth, 0.012, 0.012, 0.0025), { at: [0, 0.008, 0] });
  // keyboard, key by key
  const cols = 14, rows = 5;
  const pitch = (w * 0.86) / cols;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      if (r === 4 && c > 3 && c < 9) continue;
      kit.add('mat.fixed.rubber', box(pitch - 0.0025, 0.0016, pitch * 0.82, 0.0005), { at: [(c - cols / 2 + 0.5) * pitch, 0.0148, -depth * 0.36 + r * pitch * 0.92] });
    }
  kit.add('mat.fixed.rubber', box(pitch * 5 - 0.0025, 0.0016, pitch * 0.82, 0.0005), { at: [-pitch * 0.5, 0.0148, -depth * 0.36 + 4 * pitch * 0.92] });
  kit.add('mat.fixed.greyplastic', box(w * 0.36, 0.0006, depth * 0.3, 0.0002), { at: [0, 0.0142, depth * 0.3] });
  // lid leaning back
  const lid = depth * 0.95;
  const lean = 0.28;
  const up = (k: number, out = 0): [number, number, number] => [0, 0.014 + Math.cos(lean) * k + Math.sin(lean) * out, -depth / 2 - Math.sin(lean) * k + Math.cos(lean) * out];
  kit.add('body', box(w, lid, 0.006, 0.0025), { at: up(lid / 2), rot: [-lean, 0, 0] });
  kit.add(SCREEN, box(w - 0.008, lid - 0.012, 0.0012, 0.0004), { at: up(lid / 2 + 0.002, 0.003), rot: [-lean, 0, 0] });
}

function speaker(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.95);
  kit.add('body', box(w, h - 0.02, d, 0.006), { at: [0, 0.02 + (h - 0.02) / 2, 0], grain: 'y' });
  kit.add('mat.fixed.rubber', box(w + 0.03, 0.02, d + 0.03, 0.004), { at: [0, 0.01, 0] });
  for (const [y, r] of [[h - 0.1, 0.022], [h - 0.23, 0.065], [h - 0.4, 0.065], [h - 0.57, 0.065]] as const) {
    if (y < 0.12) continue;
    kit.add('mat.fixed.rubber', cylinder(r + 0.008, 0.006, r + 0.004, 0.002, 48), { at: [0, y, d / 2 - 0.002], rot: [Math.PI / 2, 0, 0] });
    kit.add('mat.fixed.greyplastic', cylinder(r * 0.86, 0.004, r * 0.3, 0.001, 48), { at: [0, y, d / 2 + 0.0015], rot: [Math.PI / 2, 0, 0] });
  }
}

export const electronicsBuilders = { tv, wallTv, monitor, laptop, speaker };

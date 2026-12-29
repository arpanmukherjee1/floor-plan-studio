import type { Kit, Spec } from './kit';
import { cushion, drape, pillow, piping } from './cloth';
import { box, cylinder, taper } from './shapes';

/** Beds, head against -Z. Slots: body (upholstery), legs, sheets, duvet, throw. */

const MATTRESS_TOP = 0.52;

function bed(kit: Kit, { w, d }: Spec): void {
  const head = -d / 2 + 0.1; // front face of the headboard
  const [mw, md] = [w - 0.08, d - 0.14];
  const mz = head + md / 2;

  // base and headboard, upholstered in upright channels
  kit.add('body', cushion(w, 0.24, d - 0.09, { radius: 0.03, crown: 0.004, wrinkle: 0.001 }), { at: [0, 0.22, 0.045] });
  const boards = Math.max(3, Math.round(w / 0.2));
  const bw = (w + 0.04) / boards;
  for (let i = 0; i < boards; i++)
    kit.add('body', cushion(bw - 0.002, 0.95, 0.09, { radius: 0.035, crown: 0.012, wrinkle: 0.0015, seed: i }), { at: [-(w + 0.04) / 2 + bw * (i + 0.5), 0.1 + 0.475, -d / 2 + 0.05] });
  kit.corners('legs', taper(cylinder(0.022, 0.1, 0.022), 0.7), { at: [w / 2 - 0.09, 0, d / 2 - 0.09], grain: 'y' });

  // mattress in its fitted sheet
  kit.add('sheets', cushion(mw, 0.22, md, { radius: 0.05, crown: 0.006, wrinkle: 0.002 }), { at: [0, MATTRESS_TOP - 0.11, mz] });
  kit.add('sheets', piping(mw + 0.002, md + 0.002, 0.05, 0.004), { at: [0, MATTRESS_TOP - 0.03, mz] });

  const foot = head + md;
  const fold = head + 0.62; // where the duvet is turned down
  const lie = { halfWidth: mw / 2 - 0.02, foot: foot - 0.03 };
  kit.add('duvet', drape({ ...lie, head: fold, dropSide: 0.3, dropFoot: 0.28, top: MATTRESS_TOP + 0.028, thickness: 0.045, puff: 0.032, seed: w }));
  kit.add('sheets', drape({ halfWidth: lie.halfWidth + 0.032, foot: fold + 0.24, head: fold - 0.035, dropSide: 0.26, dropFoot: 0, top: MATTRESS_TOP + 0.062, thickness: 0.014, puff: 0.032, seed: w }));
  kit.add('throw', drape({ halfWidth: lie.halfWidth + 0.034, foot: foot - 0.2, head: foot - 0.72, dropSide: 0.36, dropFoot: 0, top: MATTRESS_TOP + 0.061, thickness: 0.012, puff: 0.032, seed: w }));

  const pairs = w > 1.3 ? [-1, 1] : [0];
  const pw = w > 1.3 ? Math.min(0.72, mw / 2 - 0.03) : Math.min(0.75, mw - 0.1);
  for (const s of pairs) {
    const x = (s * mw) / 4;
    kit.add('sheets', pillow(pw, 0.19, 0.48, 3 + s), { at: [x, MATTRESS_TOP + 0.21, head + 0.14], rot: [Math.PI / 2 - 0.45, 0, s * 0.02] });
    kit.add('duvet', pillow(pw - 0.04, 0.19, 0.46, 6 + s), { at: [x * 1.02, MATTRESS_TOP + 0.17, head + 0.3], rot: [Math.PI / 2 - 0.68, 0, -s * 0.03] });
  }
  kit.add('throw', pillow(Math.min(0.55, pw), 0.14, 0.32, 9), { at: [0, MATTRESS_TOP + 0.15, head + 0.47], rot: [Math.PI / 2 - 0.72, 0, 0] });
}

function nightstand(kit: Kit, { w, d }: Spec): void {
  const [bottom, h] = [0.14, 0.52];
  const t = 0.018;
  kit.add('body', box(w, t, d), { at: [0, h - t / 2, 0] });
  kit.add('body', box(w, t, d), { at: [0, bottom + t / 2, 0] });
  kit.pair('body', box(t, h - bottom - 2 * t, d, 0.002), { at: [w / 2 - t / 2, (h + bottom) / 2, 0], grain: 'y' });
  kit.add('body', box(w - 2 * t, h - bottom - 2 * t, 0.012), { at: [0, (h + bottom) / 2, -d / 2 + 0.012] });
  kit.add('body', box(w - 2 * t - 0.006, 0.15, 0.02, 0.003), { at: [0, h - t - 0.079, d / 2 - 0.012] });
  kit.add('body', box(w - 2 * t, t, d - 0.03), { at: [0, h - t - 0.166, 0] });
  kit.add('handles', cylinder(0.011, 0.02, 0.013), { at: [0, h - t - 0.079, d / 2 - 0.002], rot: [Math.PI / 2, 0, 0] });
  kit.corners('legs', taper(cylinder(0.014, bottom, 0.014), 0.7), { at: [w / 2 - 0.05, 0, d / 2 - 0.05], rot: [-0.08, 0, 0.08], grain: 'y' });
}

export const bedBuilders = { bed, nightstand };

import { front } from './joinery';
import { tap } from './kitchen';
import { sheet } from './cloth';
import type { Kit, Spec } from './kit';
import { box, cylinder, lathe, loft, pipe, ring, slab, type P3 } from './shapes';
import { Vector3 } from 'three';
import { noise } from './noise';

/** Sanitary ware, back against -Z. Slots: body (ceramic), front (vanity), handles (taps, frames), glass. */

/** Egg-shaped ring: straight back, round front. */
function egg(w: number, back: number, frontZ: number, y: number): P3[] {
  const d = frontZ - back;
  return ring(w, d, y, 2.6, 0, back + d / 2).map(([x, yy, z]) => {
    const t = (z - back) / d; // 0 back .. 1 front
    return [x * (1 - 0.12 * Math.max(0, t - 0.45)), yy, z] as const;
  });
}

function toilet(kit: Kit, { w, d }: Spec): void {
  const [back, tip] = [-d / 2, d / 2];
  const cistern = 0.17;
  // skirted pan
  kit.add('body', loft([
    egg(w * 0.6, back + 0.02, tip - 0.16, 0),
    egg(w * 0.61, back + 0.02, tip - 0.155, 0.02),
    egg(w * 0.66, back + 0.02, tip - 0.12, 0.16),
    egg(w * 0.82, back + 0.02, tip - 0.035, 0.3),
    egg(w * 0.9, back + 0.02, tip - 0.008, 0.37),
    egg(w * 0.91, back + 0.02, tip - 0.005, 0.39),
    egg(w * 0.89, back + 0.022, tip - 0.01, 0.4),
  ]));
  // seat and lid
  const seatBack = back + cistern + 0.03;
  const lid = (y: number, grow: number) => egg(w * 0.92 + grow, seatBack - grow / 2, tip + grow / 2, y);
  kit.add('body', loft([lid(0.404, -0.012), lid(0.406, -0.002), lid(0.42, 0), lid(0.4235, -0.006)]));
  kit.add('body', loft([lid(0.4265, -0.008), lid(0.4285, 0), lid(0.439, 0.001), lid(0.446, -0.01), lid(0.449, -0.05), lid(0.45, -0.2)]));
  kit.pair('handles', cylinder(0.011, 0.02, 0.011, 0.002), { at: [0.07, 0.43, seatBack - 0.008] });
  // cistern
  kit.add('body', box(w * 0.92, 0.4, cistern, 0.03), { at: [0, 0.6, back + cistern / 2] });
  kit.add('body', box(w * 0.95, 0.03, cistern + 0.012, 0.01), { at: [0, 0.812, back + cistern / 2 + 0.002] });
  kit.add('handles', cylinder(0.022, 0.006, 0.021, 0.002), { at: [0, 0.827, back + cistern / 2] });
  kit.add('handles', cylinder(0.0205, 0.0015, 0.0205, 0.0005), { at: [0, 0.8325, back + cistern / 2] });
}

/** Wall-hung vanity: two drawers under a ceramic basin. */
function vanity(kit: Kit, { w, d }: Spec): void {
  const [bottom, top] = [0.34, 0.85];
  const h = top - bottom - 0.12;
  kit.add('front', box(w - 0.006, h, d - 0.03, 0.002), { at: [0, bottom + h / 2, -0.012], grain: 'x' });
  for (const i of [0, 1]) front(kit, 'front', { x: 0, y: bottom + h * (0.25 + i * 0.5), w: w - 0.004, h: h / 2 - 0.012, z: d / 2 - 0.004 }, 'x');
  kit.add('mat.fixed.rubber', box(w - 0.02, h - 0.004, 0.004, 0.001), { at: [0, bottom + h / 2, d / 2 - 0.024] });
  // basin: outer block and a dished bowl
  const y0 = top - 0.12;
  const bw = Math.min(0.62, w - 0.09), bd = d - 0.15;
  const bz = 0.035;
  const outer = (y: number, k = 0) => ring(w - k, d - k, y, 24);
  const bowl = (y: number, k: number, p: number) => ring(bw * k, bd * k, y, p, 0, bz);
  kit.add('body', loft([
    outer(y0, 0.004), outer(y0 + 0.002), outer(y0 + 0.006), outer(top - 0.008), outer(top - 0.004), outer(top - 0.001, 0.003), outer(top, 0.008),
    bowl(top, 1.02, 5), bowl(top - 0.004, 1, 5), bowl(top - 0.05, 0.93, 4.4), bowl(top - 0.085, 0.78, 3.6), bowl(top - 0.1, 0.5, 3), bowl(top - 0.103, 0.1, 2),
  ]));
  kit.add('handles', cylinder(0.021, 0.004, 0.019, 0.0015), { at: [0, top - 0.104, bz] });
  tap(kit, 'handles', 0, top, -d / 2 + 0.045, 0.17, 0.12);
}

function bathtub(kit: Kit, { w, d }: Spec): void {
  const h = 0.58;
  const out = (y: number, k: number, p = 3) => ring(w * k, d * (k - 0.02 * (1 - k)), y, p, 0, 0, 80);
  const inside = (y: number, kw: number, kd: number, p = 3) => ring(w * kw, d * kd, y, p, 0, 0, 80);
  kit.add('body', loft([
    out(0, 0.76), out(0.02, 0.78), out(0.2, 0.86), out(0.4, 0.94), out(h - 0.02, 0.993), out(h - 0.006, 1), out(h, 0.995),
    inside(h, 0.955, 0.9), inside(h - 0.008, 0.945, 0.88), inside(h - 0.12, 0.915, 0.83), inside(h - 0.32, 0.85, 0.73), inside(0.17, 0.79, 0.63), inside(0.135, 0.7, 0.5), inside(0.13, 0.3, 0.2),
  ]));
  kit.add('handles', cylinder(0.028, 0.004, 0.026, 0.0015), { at: [w * 0.26, 0.131, 0] });
  // floor-standing filler at the back
  const [x, z] = [w * 0.12, -d / 2 + 0.03];
  kit.add('handles', cylinder(0.04, 0.012, 0.038), { at: [x, 0, z] });
  kit.add('handles', pipe([[0, 0, 0], [0, 0.86, 0], [0, 0.86, 0.2], [0, 0.8, 0.2]], 0.0125, 0.03), { at: [x, 0, z] });
  kit.add('handles', cylinder(0.02, 0.12, 0.02), { at: [x, 0.62, z] });
  kit.add('handles', pipe([[0.02, 0, 0], [0.09, 0, 0]], 0.007), { at: [x, 0.68, z] });
}

/** Corner shower: tray, two glass screens (front and right), rain head on a rail at the back. */
function shower(kit: Kit, { w, d }: Spec): void {
  const h = 2.0;
  const t = 0.008;
  kit.add('tray', slab(w, d, 0.04, 0.012, 0.005), { at: [0, 0.02, 0] });
  kit.add('mat.metal.steel', slab(0.11, 0.11, 0.004, 0.01, 0.001), { at: [0, 0.041, -d / 2 + 0.16] });
  const glassH = h - 0.05;
  const y = 0.045 + glassH / 2;
  const fixed = w * 0.42;
  kit.add('body', box(t, glassH, d - 0.03, 0.001), { at: [w / 2 - 0.02, y, 0] });
  kit.add('body', box(fixed, glassH, t, 0.001), { at: [w / 2 - 0.02 - fixed / 2, y, d / 2 - 0.02] });
  const door = w - fixed - 0.035;
  kit.add('body', box(door, glassH - 0.012, t, 0.001), { at: [-w / 2 + 0.012 + door / 2, y, d / 2 - 0.02] });
  // slim profiles
  kit.add('handles', box(w - 0.01, 0.022, 0.022, 0.002), { at: [0, h, d / 2 - 0.02] });
  kit.add('handles', box(0.022, 0.022, d - 0.02, 0.002), { at: [w / 2 - 0.02, h, 0] });
  for (const at of [[w / 2 - 0.02, h / 2 + 0.02, d / 2 - 0.02], [w / 2 - 0.02, h / 2 + 0.02, -d / 2 + 0.011], [-w / 2 + 0.011, h / 2 + 0.02, d / 2 - 0.02]] as P3[])
    kit.add('handles', box(0.022, h - 0.04, 0.022, 0.002), { at });
  for (const s of [-1, 1]) kit.add('handles', pipe([[0, -0.15, 0], [0, -0.15, s * 0.04], [0, 0.15, s * 0.04], [0, 0.15, 0]], 0.007, 0.015), { at: [-w / 2 + door - 0.05, 1.05, d / 2 - 0.02] });
  // fittings
  const z = -d / 2 + 0.03;
  kit.add('handles', pipe([[0, 1.0, 0], [0, 2.12, 0], [0, 2.12, d * 0.42], [0, 2.09, d * 0.42]], 0.01, 0.05), { at: [0, 0, z] });
  kit.add('handles', cylinder(0.12, 0.008, 0.118, 0.002, 48), { at: [0, 2.075, z + d * 0.42] });
  kit.add('handles', pipe([[-0.14, 0, 0.02], [0.14, 0, 0.02]], 0.02), { at: [0, 1.0, z] });
  kit.pair('handles', cylinder(0.022, 0.03, 0.02, 0.003), { at: [0.14, 1.0, z + 0.02], rot: [0, 0, -Math.PI / 2] });
}

/** Ladder radiator with a folded towel, back at the wall. */
function towelRail(kit: Kit, { w }: Spec): void {
  const h = 1.1;
  const x = w / 2 - 0.015;
  kit.pair('body', pipe([[0, 0, 0], [0, h, 0]], 0.014), { at: [x, 0, 0] });
  for (let i = 0; i < 16; i++) if (i % 6 !== 5) kit.add('body', pipe([[-x, 0, 0.004], [x, 0, 0.004]], 0.009), { at: [0, 0.05 + i * 0.066, 0] });
  kit.corners('body', cylinder(0.008, 0.04, 0.008), { at: [x, 0.12, -0.04], rot: [Math.PI / 2, 0, 0] });
  const tw = w * 0.72;
  const over = 0.05 + 13 * 0.066;
  kit.add('towel', sheet(24, 60, 0.014, (u, v) => {
    // hangs from the rail: 0.42 m in front, 0.3 m behind
    const s = (v - 0.42) * 0.8;
    const r = 0.02;
    const a = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, s / r));
    const drop = Math.max(0, Math.abs(s) - (r * Math.PI) / 2);
    const xx = (u - 0.5) * tw;
    return new Vector3(xx, over + r * Math.cos(a) - drop, 0.004 - r * Math.sin(a) - Math.sign(s) * (noise(xx * 12, v * 2) * 0.004 * Math.min(1, drop * 8)));
  }));
}

function basinBowl(kit: Kit, { w }: Spec): void {
  const r = w / 2;
  kit.add('body', lathe([[0, 0], [r * 0.5, 0], [r * 0.62, 0.01], [r * 0.9, 0.08], [r, 0.13], [r - 0.004, 0.134], [r - 0.012, 0.13], [r * 0.84, 0.08], [r * 0.55, 0.025], [0, 0.016]], 64));
}

export const bathroomBuilders = { toilet, vanity, bathtub, shower, towelRail, basinBowl };

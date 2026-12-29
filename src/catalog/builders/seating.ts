import type { Kit, Spec } from './kit';
import { cushion, pillow, piping, roundCushion } from './cloth';
import { bend, box, curvedPipe, cylinder, slab, taper, type P3 } from './shapes';

/** Upholstered seats and wooden chairs. Slots: body (upholstery or wood), legs, pillows. */

const SEAT_TOP = 0.44;
const LEG = 0.13;

/** Loose seat and back cushions for a run of seats centred on x. */
function seatRun(kit: Kit, x: number, width: number, depth: number, back: number, seats: number): void {
  const cw = width / seats;
  for (let i = 0; i < seats; i++) {
    const cx = x - width / 2 + cw * (i + 0.5);
    const seed = i + 1;
    const w = cw - 0.006;
    kit.add('body', cushion(w, 0.17, depth, { crown: 0.018, radius: 0.04, seed }), { at: [cx, SEAT_TOP - 0.085, back + depth / 2] });
    for (const y of [SEAT_TOP - 0.028, SEAT_TOP - 0.142]) kit.add('body', piping(w + 0.004, depth + 0.004, 0.045, 0.004), { at: [cx, y, back + depth / 2] });
    // back cushion: lies on its face, then leans back
    const lean = 0.2 + i * 0.012;
    kit.add('body', cushion(cw - 0.012, 0.19, 0.44, { crown: 0.035, radius: 0.07, wrinkle: 0.006, seed: seed + 5 }), {
      at: [cx, SEAT_TOP + 0.2, back + 0.13],
      rot: [Math.PI / 2 - lean, 0, 0],
    });
  }
}

/** Frame: plinth, arms, back and feet round a block of seats. */
function frame(kit: Kit, w: number, d: number, arm: number): void {
  kit.add('body', box(w - 0.02, 0.15, d - 0.03, 0.02), { at: [0, LEG + 0.075, 0] });
  kit.pair('body', cushion(arm, 0.44, d, { radius: 0.045, crown: 0.01 }), { at: [w / 2 - arm / 2, LEG + 0.23, 0] });
  kit.add('body', cushion(w - arm * 2 + 0.02, 0.5, 0.15, { radius: 0.05, crown: 0.008 }), { at: [0, LEG + 0.32, -d / 2 + 0.085] });
  kit.corners('legs', taper(cylinder(0.02, LEG, 0.02), 0.65), { at: [w / 2 - 0.09, 0, d / 2 - 0.08], grain: 'y' });
}

function sofa(kit: Kit, { w, d }: Spec): void {
  const arm = 0.15;
  const inner = w - arm * 2;
  frame(kit, w, d, arm);
  const back = -d / 2 + 0.15;
  seatRun(kit, 0, inner, d - 0.17, back, Math.max(1, Math.round(inner / 0.78)));
  kit.add('pillows', pillow(0.46, 0.17, 0.46, 2), { at: [-inner / 2 + 0.22, SEAT_TOP + 0.215, back + 0.33], rot: [Math.PI / 2 - 0.42, 0.12, -0.35] });
  kit.add('pillows', pillow(0.42, 0.16, 0.42, 5), { at: [inner / 2 - 0.2, SEAT_TOP + 0.195, back + 0.33], rot: [Math.PI / 2 - 0.45, -0.1, 0.28] });
}

/** Corner sofa: a run of seats plus a chaise on the right-hand side (seen from the front: left). */
function cornerSofa(kit: Kit, { w, d }: Spec): void {
  const arm = 0.15;
  const depth = 0.95; // of the straight part
  const chaise = 0.86;
  const z = -d / 2 + depth / 2;
  const back = -d / 2 + 0.15;
  kit.add('body', box(w - 0.02, 0.15, depth - 0.03, 0.02), { at: [0, LEG + 0.075, z] });
  kit.add('body', box(chaise + arm - 0.02, 0.15, d - depth + 0.05, 0.02), { at: [w / 2 - (chaise + arm) / 2, LEG + 0.075, d / 2 - (d - depth) / 2 - 0.02] });
  kit.add('body', cushion(arm, 0.44, depth, { crown: 0.01 }), { at: [-w / 2 + arm / 2, LEG + 0.23, z] });
  kit.add('body', cushion(arm, 0.44, d, { crown: 0.01 }), { at: [w / 2 - arm / 2, LEG + 0.23, 0] });
  kit.add('body', cushion(w - arm * 2 + 0.02, 0.5, 0.15, { radius: 0.05, crown: 0.008 }), { at: [0, LEG + 0.32, -d / 2 + 0.085] });
  const run = w - arm * 2 - chaise;
  seatRun(kit, -w / 2 + arm + run / 2, run, depth - 0.17, back, Math.max(1, Math.round(run / 0.78)));
  seatRun(kit, w / 2 - arm - chaise / 2, chaise, d - 0.17, back, 1);
  const foot = taper(cylinder(0.02, LEG, 0.02), 0.65);
  for (const at of [[-w / 2 + 0.09, 0, z - depth / 2 + 0.08], [-w / 2 + 0.09, 0, z + depth / 2 - 0.08], [w / 2 - 0.09, 0, -d / 2 + 0.08], [w / 2 - 0.09, 0, d / 2 - 0.08], [w / 2 - chaise - arm + 0.08, 0, d / 2 - 0.08]] as P3[])
    kit.add('legs', foot, { at, grain: 'y' });
  kit.add('pillows', pillow(0.48, 0.17, 0.48, 3), { at: [-w / 2 + arm + 0.24, SEAT_TOP + 0.225, back + 0.34], rot: [Math.PI / 2 - 0.42, 0.1, -0.3] });
  kit.add('pillows', pillow(0.48, 0.17, 0.48, 8), { at: [w / 2 - arm - 0.25, SEAT_TOP + 0.225, back + 0.34], rot: [Math.PI / 2 - 0.42, -0.1, 0.3] });
}

/** Low round tub chair: one padded wall wrapped round a seat. */
function tubChair(kit: Kit, { w, d }: Spec): void {
  const r = Math.min(w, d) / 2 - 0.02;
  const wall = 0.15;
  const mid = r - wall / 2;
  const back = bend(cushion(mid * Math.PI * 1.28, 0.6, wall, { radius: 0.07, crown: 0.01 }), mid);
  const pos = back.attributes.position;
  // the wall drops towards the front, like an arm rest
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const front = Math.max(0, pos.getZ(i) / (mid * 2));
    if (y > -0.2) pos.setY(i, -0.2 + (y + 0.2) * (1 - 0.42 * front ** 1.4));
  }
  back.computeVertexNormals();
  kit.add('body', back, { at: [0, 0.4, -mid] });
  kit.add('body', cylinder(r - 0.05, 0.2, r - 0.04, 0.03, 64), { at: [0, 0.09, 0] });
  const seat = roundCushion(r - wall + 0.035, 0.19, 0.03);
  kit.add('body', seat, { at: [0, 0.35, 0.03] });
  kit.add('legs', cylinder(r - 0.09, 0.09, r - 0.09, 0.004, 64));
}

function pouf(kit: Kit, { w, d }: Spec): void {
  kit.add('body', cushion(w, 0.32, d, { radius: 0.07, crown: 0.025, wrinkle: 0.005 }), { at: [0, 0.26, 0] });
  kit.add('body', piping(w + 0.022, d + 0.022, 0.085, 0.005), { at: [0, 0.32, 0] });
  kit.corners('legs', taper(cylinder(0.018, 0.12, 0.018), 0.65), { at: [w / 2 - 0.08, 0, d / 2 - 0.08], grain: 'y' });
}

/** Wooden dining chair with a padded seat and a curved back rail. */
function woodChair(kit: Kit, { w, d }: Spec): void {
  const [x, z] = [w / 2 - 0.035, d / 2 - 0.045];
  const leg = (h: number) => taper(cylinder(0.017, h, 0.017), 0.7);
  kit.pair('legs', leg(0.43), { at: [x, 0, z], rot: [-0.06, 0, 0.05], grain: 'y' });
  // back legs sweep on into the uprights
  for (const s of [-1, 1])
    kit.add('legs', curvedPipe([[s * (x + 0.005), 0, -z - 0.045], [s * x, 0.25, -z - 0.005], [s * x, 0.45, -z], [s * (x - 0.004), 0.62, -z - 0.028], [s * (x - 0.01), 0.74, -z - 0.068]], 0.0155), { grain: 'y' });
  kit.add('legs', box(w - 0.09, 0.045, 0.02, 0.004), { at: [0, 0.405, z - 0.02] });
  kit.add('legs', box(w - 0.09, 0.045, 0.02, 0.004), { at: [0, 0.405, -z] });
  kit.pair('legs', box(0.02, 0.045, z * 2 - 0.03, 0.004), { at: [x - 0.005, 0.405, 0], grain: 'z' });
  kit.add('body', cushion(w - 0.015, 0.05, d - 0.05, { radius: 0.022, crown: 0.012, wrinkle: 0.001 }), { at: [0, 0.452, 0.012] });
  kit.add('legs', bend(cushion(w + 0.03, 0.12, 0.022, { radius: 0.01, crown: 0, wrinkle: 0 }), 0.8), { at: [0, 0.755, -z - 0.104], rot: [-0.16, 0, 0] });
}

function bench(kit: Kit, { w, d }: Spec): void {
  kit.add('body', cushion(w, 0.09, d, { radius: 0.03, crown: 0.012 }), { at: [0, 0.425, 0] });
  kit.add('legs', slab(w - 0.02, d - 0.02, 0.022, 0.01), { at: [0, 0.37, 0] });
  kit.corners('legs', taper(box(0.035, 0.36, 0.035, 0.004), 0.7), { at: [w / 2 - 0.08, 0.18, d / 2 - 0.05], rot: [-0.05, 0, 0.08], grain: 'y' });
}

export const seatingBuilders = { sofa, cornerSofa, tubChair, pouf, woodChair, bench };

import { cushion } from './cloth';
import { barHandle, carcass, front } from './joinery';
import type { Kit, Spec } from './kit';
import { bend, box, curvedPipe, cylinder, lathe, pipe, slab } from './shapes';

/** Desks and task seating. Slots: body, legs, handles. */

function desk(kit: Kit, { w, d }: Spec): void {
  const h = 0.74;
  const t = 0.026;
  kit.add('body', slab(w, d, t, 0.008, 0.003), { at: [0, h - t / 2, 0] });
  // drawer unit hangs on the right-hand side
  const [uw, uh] = [0.4, 0.13];
  const x = w / 2 - uw / 2 - 0.09;
  carcass(kit, 'body', uw, uh, d - 0.12, h - t - uh, x, 0.03);
  front(kit, 'body', { x, y: h - t - uh / 2, w: uw, h: uh, z: d / 2 - 0.03 }, 'x');
  barHandle(kit, x, h - t - uh / 2, d / 2 - 0.03, 0.14);
  // trestle legs in flat steel
  const s = 0.03;
  for (const side of [-1, 1]) {
    const lx = side * (w / 2 - 0.05);
    kit.add('legs', box(s, 0.02, d - 0.06, 0.002), { at: [lx, h - t - 0.01, 0] });
    kit.add('legs', box(s, 0.02, d - 0.06, 0.002), { at: [lx, 0.012, 0] });
    for (const z of [-1, 1]) kit.add('legs', box(s, h - t, 0.02, 0.002), { at: [lx, (h - t) / 2, z * (d / 2 - 0.04)] });
  }
  kit.add('legs', box(w - 0.1, 0.05, 0.016, 0.002), { at: [0, h - t - 0.05, -d / 2 + 0.05] });
}

function officeChair(kit: Kit, { w, d }: Spec): void {
  const r = Math.min(w, d) / 2 - 0.02;
  const seatY = 0.47;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    kit.add('legs', curvedPipe([[c * 0.02, 0.115, s * 0.02], [c * r * 0.5, 0.1, s * r * 0.5], [c * r, 0.075, s * r]], 0.015));
    // twin castor
    for (const o of [-0.013, 0.013])
      kit.add('mat.fixed.rubber', cylinder(0.028, 0.017, 0.028, 0.004), { at: [c * r - s * (o - 0.008), 0.028, s * r + c * (o - 0.008)], rot: [Math.PI / 2, 0, Math.PI / 2 - a + Math.PI / 2] });
    kit.add('legs', cylinder(0.008, 0.045, 0.008), { at: [c * r, 0.03, s * r] });
  }
  kit.add('legs', cylinder(0.032, 0.09, 0.028, 0.004), { at: [0, 0.075, 0] });
  kit.add('mat.metal.chrome', cylinder(0.014, 0.28, 0.014), { at: [0, 0.14, 0] });
  kit.add('mat.fixed.rubber', box(0.2, 0.045, 0.24, 0.015), { at: [0, seatY - 0.075, -0.01] });
  // seat with a waterfall front edge
  const seat = cushion(w - 0.1, 0.075, d - 0.12, { radius: 0.035, crown: 0.012, wrinkle: 0.001 });
  dip(seat, (x, z) => -0.05 * Math.max(0, (z - 0.12) / 0.12) ** 2 + 0.018 * (x / 0.24) ** 2);
  kit.add('body', seat, { at: [0, seatY, 0.02] });
  // high back, curved round the sitter and bowed at the lumbar
  const back = bend(cushion(w - 0.13, 0.6, 0.05, { radius: 0.024, crown: 0.008, wrinkle: 0.001 }), 0.62);
  const pos = back.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (1 - 0.18 * Math.max(0, y / 0.3)));
    pos.setZ(i, pos.getZ(i) + 0.03 * Math.cos((y + 0.12) * 6));
  }
  back.computeVertexNormals();
  kit.add('body', back, { at: [0, seatY + 0.38, -d / 2 + 0.09], rot: [-0.16, 0, 0] });
  kit.add('legs', curvedPipe([[0, seatY - 0.075, -0.08], [0, seatY - 0.065, -d / 2 + 0.07], [0, seatY + 0.08, -d / 2 + 0.03], [0, seatY + 0.35, -d / 2 + 0.025]], 0.017));
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.03);
    kit.add('legs', pipe([[s * 0.1, seatY - 0.06, 0], [x, seatY - 0.06, 0], [x, seatY + 0.19, 0]], 0.012, 0.05));
    kit.add('mat.fixed.rubber', cushion(0.075, 0.026, 0.25, { radius: 0.012, crown: 0.002, wrinkle: 0 }), { at: [x, seatY + 0.2, 0.02] });
  }
}

function dip(g: ReturnType<typeof cushion>, f: (x: number, z: number) => number): void {
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + f(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
}

/** Desk top accessory: tray of pencils and a notebook. */
function deskSet(kit: Kit, { w }: Spec): void {
  kit.add('body', box(w * 0.62, 0.014, 0.21, 0.004), { at: [-w * 0.15, 0.007, 0], rot: [0, 0.08, 0] });
  kit.add('mat.fixed.paper', box(w * 0.61, 0.009, 0.207, 0.001), { at: [-w * 0.15 + 0.003, 0.0072, 0.001], rot: [0, 0.08, 0] });
  kit.add('legs', lathe([[0, 0], [0.036, 0], [0.037, 0.09], [0.034, 0.09], [0.033, 0.006], [0, 0.006]], 40), { at: [w * 0.34, 0, -0.03] });
  for (let i = 0; i < 5; i++) kit.add(i % 2 ? 'mat.paint.terracotta' : 'mat.wood.oakveneer', cylinder(0.0035, 0.17, 0.0035, 0.0005, 8), { at: [w * 0.34 + (i - 2) * 0.007, 0.01, -0.03 + ((i % 3) - 1) * 0.008], rot: [0.09 * ((i % 3) - 1), 0, 0.07 * (2 - i)], grain: 'y' });
}

export const officeBuilders = { desk, officeChair, deskSet };

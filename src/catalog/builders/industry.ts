import { Shape } from 'three';
import { Bars } from './bars';
import type { Kit, Spec } from './kit';
import { hash } from './noise';
import { box, cylinder, extrude, loft, pipe, type P2, type P3 } from './shapes';

/** Warehouse, factory and yard equipment, and vehicles. Simple solids: there are many of them at once. */

const RUBBER = 'mat.fixed.rubber';
const GOODS = ['mat.fixed.cardboard', 'mat.lacquer.white', 'mat.steel.blue', 'mat.fixed.cardboard', 'mat.fixed.greyplastic'];

/** Euro pallet, 0.8 x 1.2 m, standing on y. */
function pallet(b: Bars, x: number, y: number, z: number): void {
  b.box([x, y + 0.133, z], [0.8, 0.022, 1.2]);
  for (const dx of [-0.35, 0, 0.35]) {
    b.box([x + dx, y + 0.072, z], [0.1, 0.1, 1.2]);
    b.box([x + dx, y + 0.011, z], [0.12, 0.022, 1.2], 'y');
  }
}

/** Load on a pallet: cartons in layers, drums' worth of film-wrapped goods, or plastic crates. */
function goods(b: Bars, x: number, y: number, z: number, height: number, seed: number, layered: boolean): void {
  const layers = layered ? Math.max(1, Math.round(height / 0.36)) : 1;
  const h = height / layers;
  for (let i = 0; i < layers; i++) {
    const slip = layered ? (hash(seed + i * 3) - 0.5) * 0.02 : 0;
    const w = 0.76 - (i % 2 ? 0.012 : 0);
    b.box([x + slip, y + 0.144 + (i + 0.5) * h, z - slip], [w, h - (layered ? 0.008 : 0), 1.14 - (i % 2 ? 0.012 : 0)], i ? 'y' : '');
  }
}

/** Beam racking: uprights, beams and loads on every level. Params: levels, fill (%), seed. */
function rack(kit: Kit, { w, d, num }: Spec): void {
  const levels = Math.round(num('levels', 4));
  const fill = num('fill', 80) / 100;
  const seed = num('seed', 1) * 97;
  const pitch = 1.65;
  const post = 0.1;
  const bays = Math.max(1, Math.round((w - 0.12) / 2.8));
  const bay = (w - post) / bays;
  const top = (levels - 1) * pitch + 0.5;
  const [frame, beams, wood] = [new Bars(), new Bars(), new Bars()];
  const loads = GOODS.map(() => new Bars());
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + post / 2 + i * bay;
    const height = Math.max(1.2, top + 0.6);
    for (const s of [-1, 1]) {
      frame.box([x, height / 2, s * (d / 2 - 0.05)], [post, height, 0.08], 'y');
      frame.box([x, 0.005, s * (d / 2 - 0.05)], [0.14, 0.01, 0.1], 'y');
    }
    for (let y = 0.2, k = 0; y + 1.1 < height; y += 1.1, k++) {
      const [a, b] = k % 2 ? [-1, 1] : [1, -1];
      frame.bar([x, y, a * (d / 2 - 0.08)], [x, y + 1.1, b * (d / 2 - 0.08)], 0.04, 0.03);
      frame.bar([x, y, -d / 2 + 0.08], [x, y, d / 2 - 0.08], 0.04, 0.03);
    }
  }
  for (let l = 0; l < levels; l++) {
    const y = l * pitch;
    if (l) for (const s of [-1, 1]) for (let i = 0; i < bays; i++) beams.box([-w / 2 + post / 2 + (i + 0.5) * bay, y - 0.06, s * (d / 2 - 0.05)], [bay - post, 0.12, 0.05]);
    for (let i = 0; i < bays; i++)
      for (let k = 0; k < 3; k++) {
        const n = seed + l * 311 + i * 17 + k * 5;
        if (hash(n) > fill) continue;
        const x = -w / 2 + post / 2 + i * bay + post / 2 + ((k + 0.5) / 3) * (bay - post);
        pallet(wood, x, y, 0);
        const kind = Math.floor(hash(n + 1) * GOODS.length);
        goods(loads[kind], x, y, 0, 0.75 + hash(n + 2) * 0.55, n, kind !== 1);
      }
  }
  kit.add('body', frame.geometry());
  if (!beams.empty) kit.add('beams', beams.geometry());
  if (!wood.empty) kit.add('pallets', wood.geometry(), { grain: 'z' });
  loads.forEach((b, i) => !b.empty && kit.add(GOODS[i], b.geometry()));
}

function loadedPallet(kit: Kit, { num }: Spec): void {
  const wood = new Bars();
  pallet(wood, 0, 0, 0);
  kit.add('pallets', wood.geometry(), { grain: 'z' });
  const stack = num('stack', 1.1);
  if (stack < 0.2) return;
  const load = new Bars();
  goods(load, 0, 0, 0, stack, Math.round(stack * 100), true);
  kit.add('body', load.geometry());
}

const wheel = (kit: Kit, x: number, z: number, r: number, width: number) => {
  kit.add(RUBBER, cylinder(r, width, r, 0.03, 28), { at: [x - width / 2, r, z], rot: [0, 0, -Math.PI / 2] });
  kit.add('mat.steel.galvanised', cylinder(r * 0.6, width + 0.012, r * 0.6, 0.01, 20), { at: [x - width / 2 - 0.006, r, z], rot: [0, 0, -Math.PI / 2] });
};

/** Side view (z forward, y up) pushed across the item. */
const side = (outline: readonly P2[] | Shape, width: number, bevel = 0.03) => extrude(outline, width, bevel, 12).rotateY(-Math.PI / 2);

/** Counterbalance truck, forks to the front. */
function forklift(kit: Kit): void {
  kit.add('body', side([[-1.15, 0.3], [-1.2, 0.75], [-1.05, 1.0], [-0.35, 1.02], [-0.3, 0.55], [0.3, 0.5], [0.42, 0.75], [0.55, 0.75], [0.6, 0.25], [-0.6, 0.22]], 1.02, 0.05));
  kit.add(RUBBER, box(1.04, 0.5, 0.3, 0.06), { at: [0, 0.62, -1.08] }); // counterweight
  wheel(kit, 0.45, 0.42, 0.32, 0.2);
  wheel(kit, -0.45, 0.42, 0.32, 0.2);
  wheel(kit, 0.42, -0.72, 0.25, 0.18);
  wheel(kit, -0.42, -0.72, 0.25, 0.18);
  // seat, wheel, overhead guard
  kit.add(RUBBER, box(0.5, 0.1, 0.48, 0.04), { at: [0, 1.06, -0.45] });
  kit.add(RUBBER, box(0.48, 0.5, 0.1, 0.04), { at: [0, 1.34, -0.68], rot: [-0.15, 0, 0] });
  kit.add(RUBBER, pipe([[0, 0.7, 0.3], [0, 1.18, 0.12]], 0.025));
  kit.add(RUBBER, cylinder(0.17, 0.025, 0.17, 0.01, 24), { at: [0, 1.18, 0.12], rot: [-0.4, 0, 0] });
  for (const s of [-1, 1]) kit.add('frame', pipe([[s * 0.46, 0.95, -0.95], [s * 0.44, 2.08, -0.8], [s * 0.44, 2.1, 0.2], [s * 0.46, 0.7, 0.5]], 0.03, 0.12));
  const guard = new Bars();
  for (let i = 0; i < 7; i++) guard.box([0, 2.1, -0.75 + i * 0.155], [0.9, 0.03, 0.05]);
  // mast and forks
  for (const s of [-1, 1]) {
    guard.box([s * 0.33, 1.1, 0.72], [0.08, 2.1, 0.14]);
    guard.box([s * 0.24, 1.1, 0.74], [0.05, 2.0, 0.1]);
    guard.box([s * 0.26, 0.09, 1.4], [0.12, 0.04, 1.05]);
    guard.box([s * 0.26, 0.4, 0.88], [0.12, 0.62, 0.04]);
  }
  for (const y of [0.35, 0.62, 2.1]) guard.box([0, y, 0.83], [0.92, 0.09, 0.05]);
  for (let i = 0; i < 6; i++) guard.box([-0.4 + i * 0.16, 1.0, 0.83], [0.02, 0.72, 0.02]);
  kit.add('frame', guard.geometry());
  kit.pair('mat.fixed.led', box(0.12, 0.1, 0.05, 0.02), { at: [0.36, 1.9, 0.42] });
}

/** Outside of a loading dock: cushion seal against the wall at the back, rubber buffers and guide rails. */
function dock(kit: Kit, { w, d }: Spec): void {
  const h = 3.4;
  const z = -d / 2 + 0.21;
  for (const s of [-1, 1]) {
    kit.add(RUBBER, box(0.35, h + 0.35, 0.42, 0.05), { at: [s * (w / 2 - 0.175), (h + 0.35) / 2, z] });
    kit.add('mat.steel.yellow', box(0.04, h * 0.6, 0.012), { at: [s * (w / 2 - 0.175), h * 0.4, z + 0.212] });
    kit.add('mat.steel.yellow', pipe([[s * 1.55, 0.09, z + 0.3], [s * 1.55, 0.2, z + 0.42], [s * 1.55, 0.2, z + 2.1], [s * 1.75, 0.2, z + 2.5], [s * 1.75, 0.08, z + 2.6]], 0.07, 0.1, 10));
    kit.add(RUBBER, box(0.22, 0.5, 0.16, 0.03), { at: [s * 1.2, 0.25, z + 0.05] });
  }
  kit.add(RUBBER, box(w, 0.5, 0.42, 0.05), { at: [0, h + 0.2, z] });
}

/** Steel plate in the floor that bridges the gap to the lorry. */
function leveller(kit: Kit, { w, d }: Spec): void {
  kit.add('body', box(w, 0.012, d - 0.4, 0.002), { at: [0, 0.006, -0.2] });
  kit.add('body', box(w - 0.1, 0.02, 0.4, 0.004), { at: [0, 0.012, d / 2 - 0.2] });
  const edge = new Bars();
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) if (i % 2) edge.box([s * (w / 2 - 0.06), 0.013, -d / 2 + ((i + 0.5) / 16) * d], [0.1, 0.004, d / 16]);
  kit.add('mat.steel.yellow', edge.geometry());
}

/** Round LED lamp hanging under a hall roof. Origin 2.7 m under the ceiling. */
function highbay(kit: Kit): void {
  const y = 1.95;
  kit.add('body', cylinder(0.19, 0.05, 0.17, 0.01, 28), { at: [0, y, 0] });
  kit.add('body', cylinder(0.11, 0.13, 0.08, 0.01, 20), { at: [0, y + 0.05, 0] });
  kit.add('mat.fixed.highbay', cylinder(0.165, 0.012, 0.165, 0.003, 28), { at: [0, y - 0.008, 0] });
  kit.add('body', pipe([[0, y + 0.17, 0], [0, 2.7, 0]], 0.006, 0.01, 6));
}

/** Ceiling panel lamp of offices and shops, 1.2 x 0.3 m. */
function panelLamp(kit: Kit, { w, d }: Spec): void {
  kit.add('body', box(w, 0.05, d, 0.004), { at: [0, 2.67, 0] });
  kit.add('mat.fixed.opal', box(w - 0.03, 0.012, d - 0.03, 0.002), { at: [0, 2.641, 0] });
}

/** Overhead travelling crane; its rails are part of the building. The hook hangs at y = 0, it runs on rails 2.3 m higher. */
function crane(kit: Kit, { d }: Spec): void {
  const b = new Bars();
  const r = 2.3; // top of the rails above the hook
  for (const x of [-0.6, 0.6]) {
    b.box([x, r + 0.5, 0], [0.32, 0.7, d - 0.5]);
    b.box([x, r + 0.87, 0], [0.42, 0.04, d - 0.5]);
  }
  for (const s of [-1, 1]) b.box([0, r + 0.22, s * (d / 2 - 0.05)], [2.6, 0.32, 0.26]);
  kit.add('body', b.geometry());
  const z = d * 0.14;
  kit.add('frame', box(1.7, 0.4, 0.9, 0.02), { at: [0, r + 1.1, z] });
  kit.add('frame', cylinder(0.24, 0.9, 0.24, 0.02, 20), { at: [-0.45, r + 1.1, z], rot: [0, 0, -Math.PI / 2] });
  for (const s of [-1, 1]) kit.add(RUBBER, pipe([[s * 0.1, r + 0.9, z], [s * 0.07, r - 1.6, z]], 0.012, 0.01, 6));
  kit.add('body', box(0.34, 0.36, 0.22, 0.03), { at: [0, r - 1.7, z] });
  kit.add('frame', pipe([[0, r - 1.88, z], [0, r - 2.05, z], [0.11, r - 2.15, z], [0, r - 2.26, z], [-0.11, r - 2.16, z]], 0.026, 0.06, 10));
}

/** Milling machine: enclosure with window, control panel on an arm, chip conveyor. */
function machine(kit: Kit, { w, d }: Spec): void {
  const h = 2.3;
  kit.add('body', box(w - 0.8, h, d - 0.5, 0.05), { at: [-0.1, h / 2 + 0.06, -0.1] });
  kit.add('frame', box(w - 0.7, 0.14, d - 0.42, 0.01), { at: [-0.1, 0.07, -0.1] });
  kit.add('frame', box(w * 0.42, 1.35, 0.05, 0.02), { at: [-0.35, 1.35, d / 2 - 0.34] });
  kit.add('mat.fixed.darkglass', box(w * 0.34, 0.85, 0.03, 0.01), { at: [-0.35, 1.5, d / 2 - 0.31] });
  kit.add('mat.steel.galvanised', pipe([[0.35, 1.05, d / 2 - 0.31], [0.35, 1.05, d / 2 - 0.25], [0.35, 1.65, d / 2 - 0.25], [0.35, 1.65, d / 2 - 0.31]], 0.012, 0.02, 8));
  kit.add('frame', box(0.42, 0.62, 0.1, 0.02), { at: [w / 2 - 0.42, 1.45, d / 2 - 0.2], rot: [0, -0.25, 0] });
  kit.add('mat.fixed.screen', box(0.32, 0.26, 0.02, 0.005), { at: [w / 2 - 0.434, 1.57, d / 2 - 0.15], rot: [0, -0.25, 0] });
  kit.add('frame', pipe([[w / 2 - 0.42, 1.74, d / 2 - 0.22], [w / 2 - 0.42, 2.2, d / 2 - 0.3], [w / 2 - 0.7, 2.25, -0.1]], 0.03, 0.08, 10));
  kit.add('frame', box(0.7, 0.9, 0.6, 0.02), { at: [w / 2 - 0.36, 0.45, -d / 2 + 0.5] });
  kit.add('mat.steel.galvanised', pipe([[-w * 0.2, h, -0.3], [-w * 0.2, h + 0.35, -0.3]], 0.14, 0.02, 16));
  for (const [i, c] of ['mat.steel.red', 'mat.steel.yellow', 'mat.steel.green'].entries()) if (i < 2) kit.add(c, cylinder(0.035, 0.09, 0.035, 0.004, 16), { at: [w * 0.18, h + 0.16 + i * 0.09, 0.2] });
}

/** Steel bench with a timber top, vice and drawers. */
function workbench(kit: Kit, { w, d }: Spec): void {
  kit.add('top', box(w, 0.05, d, 0.005), { at: [0, 0.875, 0] });
  for (const s of [-1, 1]) for (const z of [-1, 1]) kit.add('body', box(0.05, 0.85, 0.05), { at: [s * (w / 2 - 0.05), 0.425, z * (d / 2 - 0.05)] });
  kit.add('body', box(w - 0.1, 0.03, d - 0.1), { at: [0, 0.2, 0] });
  kit.add('body', box(0.5, 0.6, d - 0.12, 0.01), { at: [w / 2 - 0.36, 0.52, 0] });
  for (let i = 0; i < 4; i++) kit.add('mat.steel.galvanised', box(0.4, 0.012, 0.02), { at: [w / 2 - 0.36, 0.3 + i * 0.15, d / 2 - 0.05] });
  kit.add('body', box(w, 0.7, 0.03, 0.004), { at: [0, 1.3, -d / 2 + 0.015] });
  kit.add('mat.steel.blue', box(0.16, 0.12, 0.26, 0.02), { at: [-w / 2 + 0.3, 0.96, d / 2 - 0.12] });
  for (let i = 0; i < 6; i++) kit.add('mat.steel.galvanised', box(0.025, 0.16 + (i % 3) * 0.06, 0.02), { at: [-w / 2 + 0.35 + i * 0.16, 1.35, -d / 2 + 0.045] });
}

/** Side view of a car body with round wheel arches. */
function carBody(front: number, back: number, r: number): Shape {
  const s = new Shape();
  s.moveTo(-2.12, 0.42).lineTo(-2.05, 0.24).lineTo(back - r, 0.2).absarc(back, 0.32, r, Math.PI, 0, true).lineTo(front - r, 0.2);
  s.absarc(front, 0.32, r, Math.PI, 0, true).lineTo(2.02, 0.22).lineTo(2.13, 0.4);
  return s.quadraticCurveTo(2.15, 0.62, 1.98, 0.7).quadraticCurveTo(1.5, 0.84, 0.95, 0.9).lineTo(-1.62, 0.98).quadraticCurveTo(-2.05, 0.97, -2.12, 0.8).lineTo(-2.12, 0.42) as Shape;
}

/** Four-sided ring for a car's glasshouse at height y, from z0 to z1. */
const pane = (w: number, y: number, z0: number, z1: number): P3[] => [[-w, y, z1], [w, y, z1], [w, y, z0], [-w, y, z0]];

/** Hatchback, 4.25 x 1.8 m. Slots: body. */
function car(kit: Kit): void {
  const [front, back, r] = [1.32, -1.28, 0.36];
  kit.add('body', side(carBody(front, back, r), 1.78, 0.05));
  kit.add(RUBBER, box(1.5, 0.4, 3.7, 0.02), { at: [0, 0.45, 0] });
  // glasshouse: dark glass with body-coloured roof and pillars over it
  kit.add('mat.fixed.darkglass', loft([pane(0.81, 0.86, -1.72, 1.02), pane(0.62, 1.42, -1.35, 0.12)]));
  kit.add('body', loft([pane(0.625, 1.405, -1.4, 0.16), pane(0.6, 1.45, -1.32, 0.06)]));
  for (const s of [-1, 1]) {
    kit.add('body', new Bars().bar([s * 0.8, 0.88, 1.0], [s * 0.615, 1.42, 0.12], 0.06).bar([s * 0.8, 0.9, -1.68], [s * 0.615, 1.42, -1.34], 0.1, 0.05).bar([s * 0.805, 0.88, -0.45], [s * 0.62, 1.42, -0.5], 0.07, 0.03).geometry());
    for (const z of [front, back]) wheel(kit, s * 0.78, z, 0.32, 0.2);
    kit.add('body', box(0.16, 0.11, 0.1, 0.03), { at: [s * 0.95, 0.96, 0.72] });
    kit.add('mat.fixed.opal', box(0.36, 0.1, 0.16, 0.03), { at: [s * 0.62, 0.64, 1.99], rot: [0.2, s * 0.22, 0] });
    kit.add('mat.fixed.redlight', box(0.2, 0.18, 0.08, 0.03), { at: [s * 0.74, 0.78, -2.1] });
  }
  kit.add('mat.fixed.darkglass', box(0.95, 0.12, 0.05, 0.02), { at: [0, 0.48, 2.12] });
  for (const z of [2.15, -2.15]) kit.add('mat.lacquer.white', box(0.5, 0.1, 0.012, 0.002), { at: [0, z > 0 ? 0.36 : 0.55, z] });
}

/** Box semi-trailer backed up to a dock (doors to the back), with its tractor. 16.2 m long. */
function trailer(kit: Kit, { d }: Spec): void {
  const [z0, z1] = [-d / 2, d / 2 - 3.1];
  const box0 = new Bars().box([0, 2.55, (z0 + z1) / 2], [2.5, 2.75, z1 - z0]);
  kit.add('body', box0.geometry());
  const frame = new Bars();
  for (const s of [-1, 1]) {
    frame.box([s * 0.45, 1.05, (z0 + z1) / 2], [0.14, 0.28, z1 - z0 - 0.2]);
    frame.box([s * 1.2, 0.85, (z0 + z1) / 2 + 0.6], [0.04, 0.5, 5.2]); // side guard
    frame.box([s * 0.7, 0.55, z1 - 2.6], [0.12, 0.95, 0.12]); // landing legs
    for (const y of [1.3, 3.8]) frame.box([s * 0.6, y, z0 - 0.02], [1.1, 0.05, 0.03]);
    for (const k of [0.3, 0.85]) frame.box([s * k, 2.55, z0 - 0.02], [0.035, 2.6, 0.03]);
    kit.add('mat.fixed.redlight', box(0.4, 0.12, 0.04, 0.01), { at: [s * 0.95, 1.05, z0 + 0.02] });
    for (let i = 0; i < 3; i++) wheel(kit, s * 1.02, z0 + 1.9 + i * 1.3, 0.5, 0.36);
    wheel(kit, s * 1.02, z1 - 0.4, 0.5, 0.42);
    wheel(kit, s * 1.08, d / 2 - 0.95, 0.5, 0.3);
    kit.add(RUBBER, box(0.08, 0.5, 0.2, 0.03), { at: [s * 1.3, 2.2, d / 2 - 0.25] });
  }
  frame.box([0, 0.75, d / 2 - 2], [0.9, 0.35, 3.9]);
  kit.add(RUBBER, frame.geometry());
  // tractor cab
  kit.add('cab', side([[d / 2 - 2.05, 0.95], [d / 2 - 2.05, 3.5], [d / 2 - 1.5, 3.65], [d / 2 - 0.5, 3.1], [d / 2 - 0.08, 1.75], [d / 2, 0.45], [d / 2 - 0.4, 0.4], [d / 2 - 0.45, 0.95]], 2.44, 0.06));
  kit.add('mat.fixed.darkglass', box(2.2, 0.95, 0.04, 0.02), { at: [0, 2.42, d / 2 - 0.27], rot: [-0.3, 0, 0] });
  kit.pair('mat.fixed.darkglass', box(0.03, 0.75, 0.9, 0.01), { at: [1.215, 2.35, d / 2 - 0.95] });
  kit.add(RUBBER, box(1.7, 0.6, 0.05, 0.03), { at: [0, 1.25, d / 2 - 0.03], rot: [-0.05, 0, 0] });
  kit.pair('mat.fixed.opal', box(0.4, 0.2, 0.06, 0.03), { at: [0.92, 0.72, d / 2 - 0.02] });
}

export const industryBuilders = { rack, loadedPallet, forklift, dock, leveller, highbay, panelLamp, crane, machine, workbench, car, trailer };

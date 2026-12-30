import { Bars } from './bars';
import type { Kit, Spec } from './kit';
import { hash } from './noise';
import { box, cylinder, lathe, pipe, slab } from './shapes';

/** Shop, school, farm and street furniture. */

const STEEL = 'mat.steel.galvanised';
const PACKS = ['mat.steel.signalred', 'mat.steel.yellow', 'mat.steel.green', 'mat.steel.blue', 'mat.lacquer.white', 'mat.fixed.cardboard', 'mat.steel.orange'];

/** Packs side by side on a shelf, from x0 to x1, facing z. */
function packs(into: Bars[], x0: number, x1: number, y: number, room: number, z: number, depth: number, seed: number): void {
  let x = x0;
  for (let i = 0; x < x1 - 0.12; i++) {
    const n = seed + i * 7;
    const width = Math.min(x1 - x, 0.25 + hash(n) * 0.5); // one product, several packs wide
    const h = room * (0.55 + hash(n + 1) * 0.35);
    const kind = into[Math.floor(hash(n + 2) * into.length)];
    const count = Math.max(1, Math.round(width / (0.1 + hash(n + 3) * 0.12)));
    for (let k = 0; k < count; k++) kind.box([x + ((k + 0.5) / count) * width, y + h / 2, z], [width / count - 0.012, h, depth], 'y');
    x += width + 0.015;
  }
}

/** Double-sided supermarket shelving, 1 m bays. */
function gondola(kit: Kit, { w, d, num }: Spec): void {
  const h = 1.75;
  const frame = new Bars();
  const goods = PACKS.map(() => new Bars());
  const seed = num('stock', 1) * 131;
  frame.box([0, h / 2, 0], [w, h, 0.04]);
  frame.box([0, 0.08, 0], [w, 0.16, d]);
  for (const s of [-1, 1]) {
    frame.box([s * (w / 2 + 0.01), h / 2, 0], [0.03, h, d * 0.9]);
    for (let l = 0; l < 5; l++) {
      const y = l ? 0.18 + l * 0.33 : 0.16;
      const deep = l ? d / 2 - 0.08 : d / 2 - 0.02;
      if (l) frame.box([0, y - 0.012, (s * (deep + 0.02)) / 2], [w, 0.024, deep]).box([0, y - 0.02, s * (deep + 0.005)], [w, 0.045, 0.01]);
      packs(goods, -w / 2 + 0.03, w / 2 - 0.03, y, 0.3, s * (deep / 2 + 0.02), deep * 0.86, seed + l * 53 + (s > 0 ? 700 : 0));
    }
  }
  kit.add('body', frame.geometry());
  goods.forEach((b, i) => !b.empty && kit.add(PACKS[i], b.geometry()));
}

/** Refrigerated wall cabinet, lit from the canopy. */
function chiller(kit: Kit, { w, d }: Spec): void {
  const h = 2.05;
  const frame = new Bars();
  const goods = PACKS.slice(0, 5).map(() => new Bars());
  frame.box([0, h / 2, -d / 2 + 0.05], [w, h, 0.1]).box([0, 0.18, 0], [w, 0.36, d]).box([0, h - 0.09, 0.02], [w, 0.18, d - 0.06]);
  for (const s of [-1, 1]) frame.box([s * (w / 2 - 0.02), h / 2, 0], [0.04, h, d - 0.02]);
  for (let l = 0; l < 4; l++) {
    const y = 0.4 + l * 0.38;
    if (l) frame.box([0, y - 0.01, -0.06], [w - 0.08, 0.02, d - 0.3]);
    packs(goods, -w / 2 + 0.06, w / 2 - 0.06, y, 0.3, -0.06, d - 0.36, l * 41 + 9);
  }
  kit.add('body', frame.geometry());
  kit.add('mat.fixed.led', box(w - 0.1, 0.015, 0.04), { at: [0, h - 0.19, d / 2 - 0.12] });
  goods.forEach((b, i) => !b.empty && kit.add(PACKS[i], b.geometry()));
}

/** Checkout with conveyor belt, scanner and screen; the cashier sits on the left. */
function till(kit: Kit, { w, d }: Spec): void {
  kit.add('body', box(w * 0.5, 0.82, d, 0.02), { at: [w * 0.25, 0.41, 0] });
  kit.add('mat.fixed.rubber', slab(w * 0.42, d * 0.62, 0.03, 0.02), { at: [w * 0.25, 0.835, -d * 0.16] });
  kit.add(STEEL, slab(w * 0.46, d * 0.3, 0.03, 0.02), { at: [w * 0.25, 0.84, d * 0.32] });
  kit.add('mat.fixed.darkglass', slab(0.2, 0.2, 0.012, 0.01), { at: [w * 0.25, 0.862, d * 0.2] });
  kit.add(STEEL, pipe([[w * 0.05, 0.82, d * 0.2], [w * 0.05, 1.25, d * 0.2]], 0.02, 0.02, 10));
  kit.add('mat.fixed.screen', box(0.3, 0.22, 0.03, 0.01), { at: [w * 0.02, 1.32, d * 0.2], rot: [0, -Math.PI / 2, 0] });
  kit.add('mat.fixed.rubber', cylinder(0.2, 0.06, 0.2, 0.02, 24), { at: [-w * 0.25, 0.5, d * 0.15] });
  kit.add(STEEL, cylinder(0.025, 0.5, 0.025), { at: [-w * 0.25, 0, d * 0.15] });
  kit.add(STEEL, pipe([[w * 0.45, 0.82, -d / 2 + 0.1], [w * 0.45, 2.0, -d / 2 + 0.1]], 0.02, 0.02, 10));
  kit.add('mat.fixed.opal', box(0.3, 0.3, 0.1, 0.02), { at: [w * 0.45 - 0.12, 2.1, -d / 2 + 0.1] });
}

/** Whiteboard with a pen tray and a projector screen frame; hangs at reading height. */
function board(kit: Kit, { w }: Spec): void {
  kit.add('body', box(w, 1.2, 0.02, 0.004), { at: [0, 1.5, -0.01] });
  const f = new Bars();
  for (const s of [-1, 1]) f.box([0, 1.5 + s * 0.61, 0], [w + 0.04, 0.03, 0.035]).box([s * (w / 2 + 0.01), 1.5, 0], [0.03, 1.24, 0.035]);
  f.box([0, 0.88, 0.03], [w * 0.6, 0.015, 0.07]);
  kit.add(STEEL, f.geometry());
}

/** Table for two with two chairs behind it, facing +Z. */
function schoolDesk(kit: Kit, { w, d }: Spec): void {
  const [y, front] = [0.72, d / 2 - 0.27];
  kit.add('top', slab(w, 0.54, 0.025, 0.02), { at: [0, y, front] });
  for (const s of [-1, 1]) {
    kit.add('body', pipe([[s * (w / 2 - 0.08), 0, front - 0.2], [s * (w / 2 - 0.08), y - 0.02, front - 0.2], [s * (w / 2 - 0.08), y - 0.02, front + 0.2], [s * (w / 2 - 0.08), 0, front + 0.2]], 0.014, 0.05, 8));
    const x = s * w * 0.25;
    const z = -d / 2 + 0.24;
    kit.add('seat', box(0.38, 0.018, 0.37, 0.009), { at: [x, 0.43, z + 0.03] });
    kit.add('seat', box(0.38, 0.2, 0.016, 0.008), { at: [x, 0.72, z - 0.17], rot: [-0.14, 0, 0] });
    for (const k of [-1, 1]) {
      kit.add('body', pipe([[x + k * 0.17, 0, z + 0.18], [x + k * 0.17, 0.42, z + 0.16], [x + k * 0.17, 0.42, z - 0.14], [x + k * 0.17, 0.8, z - 0.2]], 0.01, 0.04, 6));
      kit.add('body', pipe([[x + k * 0.17, 0.4, z - 0.1], [x + k * 0.17, 0, z - 0.2]], 0.01, 0.02, 6));
    }
  }
}

/** Stack of round straw bales. */
function bales(kit: Kit): void {
  const bale = () => lathe([[0, 0], [0.55, 0], [0.6, 0.05], [0.61, 0.6], [0.6, 1.15], [0.55, 1.2], [0, 1.2]], 28);
  for (const x of [-0.61, 0.61]) kit.add('body', bale(), { at: [x - 0.0, 0.61, 0.6], rot: [-Math.PI / 2, 0, 0] });
  kit.add('body', bale(), { at: [0, 1.66, 0.6], rot: [-Math.PI / 2, 0.4, 0] });
}

/** Raised bed with a crop in rows. `crop` 0 lettuce, 1 tomatoes on canes, 2 herbs. */
function growbed(kit: Kit, { w, d, num }: Spec): void {
  const h = 0.45;
  for (const s of [-1, 1]) {
    kit.add('body', box(w, h, 0.03, 0.004), { at: [0, h / 2, s * (d / 2 - 0.015)] });
    kit.add('body', box(0.03, h, d - 0.06, 0.004), { at: [s * (w / 2 - 0.015), h / 2, 0], grain: 'z' });
  }
  kit.add('mat.fixed.soil', box(w - 0.06, 0.05, d - 0.06), { at: [0, h - 0.06, 0] });
  const crop = Math.round(num('crop', 0));
  const [step, rows] = crop === 1 ? [0.5, 2] : crop === 2 ? [0.26, 4] : [0.32, 3];
  const leaves = new Bars();
  const canes = new Bars();
  const n = Math.floor((w - 0.2) / step);
  for (let i = 0; i < n; i++)
    for (let r = 0; r < rows; r++) {
      const k = i * 13 + r * 5;
      const x = (i - (n - 1) / 2) * step + (hash(k) - 0.5) * 0.04;
      const z = (r - (rows - 1) / 2) * ((d - 0.2) / rows);
      const tall = crop === 1 ? 1.5 : 0;
      if (tall) canes.box([x, h + 0.8, z], [0.02, 1.7, 0.02], 'y');
      const count = tall ? 16 : 9;
      for (let l = 0; l < count; l++) {
        const a = l * 2.4 + hash(k + l) * 0.6;
        const y = h - 0.03 + (tall ? 0.1 + (l / count) * tall : 0.02);
        const reach = (tall ? 0.2 : crop === 2 ? 0.09 : 0.14) * (0.75 + hash(k + l + 40) * 0.5);
        const lift = tall ? 0.03 : 0.05 + (l / count) * 0.12;
        leaves.bar([x, y, z], [x + Math.cos(a) * reach, y + lift, z + Math.sin(a) * reach], 0.006, tall ? 0.09 : 0.075);
      }
    }
  kit.add('crop', leaves.geometry());
  if (!canes.empty) kit.add('body', canes.geometry(), { grain: 'y' });
}

/** Column light for streets and car parks, its arm reaching to +Z. */
function streetLight(kit: Kit, { d, num }: Spec): void {
  const h = num('height', 6);
  kit.add('body', cylinder(0.08, h - 0.4, 0.05, 0.01, 18), { at: [0, 0, -d / 2 + 0.1] });
  kit.add('body', pipe([[0, h - 0.5, -d / 2 + 0.1], [0, h, -d / 2 + 0.2], [0, h + 0.05, d / 2 - 0.5]], 0.035, 0.3, 12));
  kit.add('body', box(0.28, 0.07, 0.6, 0.03), { at: [0, h + 0.05, d / 2 - 0.35] });
  kit.add('mat.fixed.highbay', box(0.2, 0.01, 0.42, 0.003), { at: [0, h + 0.012, d / 2 - 0.35] });
}

function bollard(kit: Kit, { w }: Spec): void {
  const r = w / 2 - 0.02;
  kit.add('body', cylinder(r, 0.95, r, 0.03, 24));
  kit.add('mat.lacquer.white', cylinder(r + 0.003, 0.08, r + 0.003, 0.002, 24), { at: [0, 0.74, 0] });
}

/** Glass shelter with a bench and a timetable, open to +Z. */
function busShelter(kit: Kit, { w, d }: Spec): void {
  const h = 2.4;
  kit.add('body', box(w, 0.09, d, 0.02), { at: [0, h + 0.03, 0] });
  for (const s of [-1, 0, 1]) kit.add('body', box(0.07, h, 0.07, 0.006), { at: [s * (w / 2 - 0.08), h / 2, -d / 2 + 0.12] });
  for (const s of [-1, 1]) kit.add('glass', box(w / 2 - 0.14, h - 0.35, 0.012, 0.002), { at: [s * (w / 4 - 0.02), h / 2 + 0.1, -d / 2 + 0.12] });
  kit.add('glass', box(0.012, h - 0.35, d * 0.55, 0.002), { at: [-w / 2 + 0.08, h / 2 + 0.1, -d * 0.12] });
  kit.add('body', box(0.12, 1.9, d * 0.62, 0.02), { at: [w / 2 - 0.08, 1.15, -0.05] });
  kit.add('mat.fixed.opal', box(0.02, 1.6, d * 0.54, 0.004), { at: [w / 2 - 0.145, 1.2, -0.05] });
  kit.add('seat', box(w * 0.5, 0.05, 0.34, 0.015), { at: [-0.2, 0.47, -d / 2 + 0.42] });
  for (const s of [-1, 1]) kit.add('body', box(0.05, 0.45, 0.28, 0.006), { at: [-0.2 + s * w * 0.2, 0.225, -d / 2 + 0.42] });
}

/** Welded mesh fence panels between posts. */
function meshFence(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 2);
  const n = Math.max(1, Math.round(w / 2.5));
  const [posts, wires] = [new Bars(), new Bars()];
  for (let i = 0; i <= n; i++) posts.box([-w / 2 + (i / n) * w, h / 2 + 0.02, 0], [0.06, h + 0.04, 0.06], 'y');
  const gap = w > 30 ? 0.2 : 0.1;
  for (let i = 1; i < w / gap; i++) wires.box([-w / 2 + i * gap, h / 2 + 0.03, 0.03], [0.006, h - 0.06, 0.006], 'yY');
  for (let y = 0.08; y < h; y += 0.2) wires.box([0, y, 0.037], [w, 0.007, 0.007], 'xX');
  kit.add('body', posts.geometry());
  kit.add('body', wires.geometry());
}

/** Tubular spectator rail with an infill of one lower bar. */
function rail(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 1.1);
  const n = Math.max(1, Math.round(w / 2.5));
  for (let i = 0; i <= n; i++) kit.add('body', cylinder(0.024, h, 0.024, 0.003, 10), { at: [-w / 2 + (i / n) * w, 0, 0] });
  for (const y of [h, h * 0.52]) kit.add('body', cylinder(0.024, w, 0.024, 0.003, 10), { at: [-w / 2, y, 0], rot: [0, 0, -Math.PI / 2] });
}

export const placeBuilders = { gondola, chiller, till, board, schoolDesk, bales, growbed, streetLight, bollard, busShelter, meshFence, rail };

import { BufferGeometry, Float32BufferAttribute } from 'three';
import { cushion, pillow } from './cloth';
import type { Kit, Spec } from './kit';
import { box, cylinder, lathe, loft, pipe, ring, slab } from './shapes';

/** Garden furniture and planters. Slots: body, cushions, legs. */

/** Slatted timber lounger with a raised back. */
function sunLounger(kit: Kit, { w, d }: Spec): void {
  const y = 0.3;
  const hinge = -d / 2 + 0.72;
  const seat = d / 2 - hinge;
  kit.pair('body', box(0.045, 0.07, d, 0.005), { at: [w / 2 - 0.0225, y - 0.035, 0], grain: 'z' });
  for (const z of [-d / 2 + 0.12, d / 2 - 0.12]) kit.pair('body', box(0.05, y - 0.07, 0.06, 0.005), { at: [w / 2 - 0.025, (y - 0.07) / 2, z], grain: 'y' });
  const n = Math.floor(seat / 0.075);
  for (let i = 0; i < n; i++) kit.add('body', box(w - 0.09, 0.018, 0.058, 0.004), { at: [0, y - 0.012, d / 2 - 0.04 - i * 0.075] });
  const lean = 0.62; // back rest angle above flat
  const along = (k: number, off: number): [number, number, number] => [0, y + Math.sin(lean) * k + Math.cos(lean) * off, hinge - Math.cos(lean) * k + Math.sin(lean) * off];
  for (let i = 0; i < 9; i++) kit.add('body', box(w - 0.1, 0.018, 0.058, 0.004), { at: along(0.05 + i * 0.076, -0.01), rot: [lean, 0, 0] });
  kit.add('cushions', cushion(w - 0.08, 0.07, seat - 0.03, { radius: 0.03, crown: 0.01 }), { at: [0, y + 0.037, hinge + seat / 2] });
  kit.add('cushions', cushion(w - 0.08, 0.07, 0.72, { radius: 0.03, crown: 0.01, seed: 4 }), { at: along(0.37, 0.037), rot: [lean, 0, 0] });
  kit.add('cushions', pillow(0.46, 0.11, 0.24, 4), { at: along(0.58, 0.11), rot: [lean, 0, 0] });
}

/** Two-seat garden sofa in a slim metal frame. */
function gardenSofa(kit: Kit, { w, d }: Spec): void {
  const s = 0.03;
  const [x, z] = [w / 2 - s / 2, d / 2 - s / 2];
  for (const sx of [-1, 1]) {
    kit.add('body', pipe([[sx * x, 0.02, z], [sx * x, 0.6, z], [sx * x, 0.6, -z], [sx * x, 0.02, -z]], 0.016, 0.05));
    for (let i = 1; i < 5; i++) kit.add('body', pipe([[sx * x, 0.32, -z + (i / 5) * 2 * z], [sx * x, 0.6, -z + (i / 5) * 2 * z]], 0.006));
  }
  kit.add('body', box(w - s, 0.03, d - s, 0.004), { at: [0, 0.3, 0] });
  for (let i = 0; i <= 14; i++) kit.add('body', pipe([[0, 0.3, 0], [0, 0.72, -0.05]], 0.006), { at: [-x + (i / 14) * 2 * x, 0, -z] });
  kit.add('body', pipe([[-x, 0.72, -z - 0.05], [x, 0.72, -z - 0.05]], 0.012));
  const seats = Math.max(1, Math.round(w / 0.75));
  const cw = (w - 0.1) / seats;
  for (let i = 0; i < seats; i++) {
    const cx = -(w - 0.1) / 2 + cw * (i + 0.5);
    kit.add('cushions', cushion(cw - 0.008, 0.13, d - 0.1, { crown: 0.016, seed: i }), { at: [cx, 0.38, 0.02] });
    kit.add('cushions', cushion(cw - 0.015, 0.14, 0.4, { crown: 0.025, radius: 0.06, seed: i + 3 }), { at: [cx, 0.62, -z + 0.1], rot: [Math.PI / 2 - 0.15, 0, 0] });
  }
}

/** Centre-pole parasol, eight ribs, canvas sagging between them. */
function parasol(kit: Kit, { w }: Spec): void {
  const h = 2.5;
  const rim = 2.12;
  const r = w / 2;
  kit.add('base', cylinder(0.25, 0.06, 0.24, 0.01, 48));
  kit.add('legs', cylinder(0.03, 0.2, 0.026), { at: [0, 0.06, 0] });
  kit.add('legs', cylinder(0.021, h - 0.08, 0.021), { at: [0, 0.06, 0], grain: 'y' });
  const ribs = 8;
  const positions: number[] = [];
  const index: number[] = [];
  const [na, nr] = [ribs * 8, 10];
  const canopy = (a: number, k: number, down: number): [number, number, number] => {
    const inSector = ((a / (Math.PI * 2)) * ribs) % 1;
    const sag = Math.sin(inSector * Math.PI);
    const flat = Math.cos(Math.PI / ribs) / Math.cos((inSector - 0.5) * ((Math.PI * 2) / ribs)); // straight hem between ribs
    const rr = r * k * (1 + (flat - 1) * 0.92);
    return [Math.cos(a) * rr, h - (h - rim) * k ** 1.15 - sag * 0.05 * k - down, Math.sin(a) * rr];
  };
  for (let j = 0; j <= nr + 1; j++)
    for (let i = 0; i <= na; i++) positions.push(...canopy((i / na) * Math.PI * 2, Math.min(1, j / nr), j > nr ? 0.13 : 0));
  for (let j = 0; j <= nr; j++)
    for (let i = 0; i < na; i++) {
      const a = j * (na + 1) + i, b = a + na + 1;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const top = new BufferGeometry();
  top.setAttribute('position', new Float32BufferAttribute(positions, 3));
  top.setIndex(index);
  top.computeVertexNormals();
  // a second skin facing down, so the canvas needs no double-sided material
  const under = top.clone();
  under.setIndex(index.toReversed());
  under.translate(0, -0.004, 0);
  under.computeVertexNormals();
  kit.add('body', top).add('body', under);
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2;
    const [x, y, z] = canopy(a, 0.99, 0.02);
    kit.add('legs', pipe([[0, h - 0.02, 0], [x, y, z]], 0.007), { grain: 'x' });
    const [mx, my, mz] = canopy(a, 0.5, 0.02);
    kit.add('legs', pipe([[0, 1.95, 0], [mx, my, mz]], 0.006));
  }
  kit.add('legs', cylinder(0.035, 0.06, 0.035), { at: [0, 1.92, 0] });
  kit.add('legs', lathe([[0, 0.07], [0.02, 0.05], [0.026, 0.03], [0.014, 0.012], [0.03, 0]].toReversed() as [number, number][]), { at: [0, h - 0.01, 0] });
}

/** Tapered pot with a rolled rim and soil; a plant stands in it (see `planted` on the entry). */
function pot(kit: Kit, { num }: Spec): void {
  const r = num('potWidth', 0.36) / 2;
  const h = num('potHeight', 0.34);
  kit.add('pot', lathe([[0, 0], [r * 0.74, 0], [r * 0.78, 0.008], [r * 0.98, h - 0.012], [r * 0.985, h - 0.003], [r * 0.965, h], [r * 0.9, h], [r * 0.885, h - 0.006], [r * 0.86, h - 0.05]], 64));
  soil(kit, r * 0.875, h - 0.035);
}

function soil(kit: Kit, r: number, y: number): void {
  const rings = [1, 0.8, 0.55, 0.3].map((k, i) => ring(r * 2 * k, r * 2 * k, 0, 2, 0, 0, 40).map(([x, , z], j) => [x, i * 0.004 + Math.sin(j * 2.7 + i * 5) * 0.004, z] as const));
  kit.add('mat.fixed.soil', loft(rings, false, true), { at: [0, y, 0] });
}

/** Tall square planter in stone or metal. */
function squarePlanter(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.5);
  const sq = (y: number, k: number) => ring(w * k, d * k, y, 40, 0, 0, 80);
  kit.add('pot', loft([sq(0, 0.94), sq(0.004, 0.95), sq(h - 0.004, 1), sq(h, 0.99), sq(h, 0.9), sq(h - 0.06, 0.89)], true, false));
  kit.add('mat.fixed.soil', slab(w * 0.9, d * 0.9, 0.02, 0.005, 0.004), { at: [0, h - 0.05, 0] });
}

/** Kettle barbecue. */
function barbecue(kit: Kit, { w }: Spec): void {
  const r = w / 2 - 0.03;
  const y = 0.74;
  const half = (s: number) => Array.from({ length: 12 }, (_, i) => {
    const a = (i / 11) * (Math.PI / 2);
    return [r * Math.cos(a), s * r * 0.78 * Math.sin(a)] as [number, number];
  });
  kit.add('body', lathe([...half(-1).toReversed(), [r + 0.008, 0]], 56), { at: [0, y, 0] });
  kit.add('body', lathe([[r + 0.01, 0.004], ...half(1)], 56), { at: [0, y + 0.004, 0] });
  kit.add('legs', lathe([[r + 0.004, -0.004], [r + 0.013, -0.004], [r + 0.013, 0.008], [r + 0.004, 0.008]], 56), { at: [0, y, 0] });
  kit.add('mat.wood.walnut', pipe([[-0.08, 0, 0], [0.08, 0, 0]], 0.012), { at: [0, y + r * 0.78 + 0.05, 0] });
  for (const s of [-1, 1]) kit.add('legs', cylinder(0.005, 0.05, 0.005), { at: [s * 0.07, y + r * 0.78 - 0.005, 0] });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    kit.add('legs', pipe([[Math.cos(a) * r * 0.55, y - r * 0.6, Math.sin(a) * r * 0.55], [Math.cos(a) * r * 1.05, 0.01, Math.sin(a) * r * 1.05]], 0.011));
  }
  kit.add('legs', cylinder(r * 0.62, 0.012, r * 0.66, 0.003, 48), { at: [0, 0.26, 0] });
}

function pergola(kit: Kit, { w, d }: Spec): void {
  const h = 2.4;
  const p = 0.12;
  kit.corners('body', box(p, h - 0.14, p, 0.006), { at: [w / 2 - p / 2, (h - 0.14) / 2, d / 2 - p / 2], grain: 'y' });
  for (const s of [-1, 1]) kit.add('body', box(w + 0.16, 0.16, 0.05, 0.005), { at: [0, h - 0.13, s * (d / 2 - p / 2)] });
  const n = Math.max(4, Math.round(w / 0.38));
  for (let i = 0; i <= n; i++) kit.add('body', box(0.045, 0.12, d + 0.16, 0.004), { at: [-w / 2 + p / 2 + (i / n) * (w - p), h, 0], grain: 'z' });
}

/** Just the soil, for scanned planters that come empty. */
function soilBed(kit: Kit, { w, d, num }: Spec): void {
  kit.add('mat.fixed.soil', slab(w - 0.09, d - 0.09, 0.03, 0.01, 0.008), { at: [0, num('soil', 0.33), 0] });
}

export const outdoorBuilders = { soilBed, sunLounger, gardenSofa, parasol, pot, squarePlanter, barbecue, pergola };

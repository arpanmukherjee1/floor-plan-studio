import { barHandle, carcass, front, knob } from './joinery';
import type { Kit, Spec } from './kit';
import { hash } from './noise';
import { box, cylinder, pipe, taper, turned } from './shapes';

/** Freestanding storage. Slots: body, handles, legs; shelves also carry books. */

function wardrobe(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 2.2);
  const plinth = 0.06;
  kit.add('body', box(w - 0.02, plinth, d - 0.06), { at: [0, plinth / 2, -0.02] });
  carcass(kit, 'body', w, h - plinth, d, plinth);
  const doors = Math.max(2, 2 * Math.round(w / 1.0));
  const dw = w / doors;
  for (let i = 0; i < doors; i++) {
    const x = -w / 2 + dw * (i + 0.5);
    front(kit, 'body', { x, y: plinth + (h - plinth) / 2, w: dw, h: h - plinth, z: d / 2 });
    barHandle(kit, x + (i % 2 ? -1 : 1) * (dw / 2 - 0.045), 1.05, d / 2, 0.32, true);
  }
}

function drawerChest(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 0.8);
  const legs = 0.14;
  carcass(kit, 'body', w - 0.01, h - legs - 0.02, d - 0.006, legs, 0, -0.003);
  kit.add('body', box(w + 0.012, 0.022, d + 0.012, 0.004), { at: [0, h - 0.011, 0] });
  const cols = Math.max(1, Math.round(w / 0.6));
  const rows = 3;
  const [cw, rh] = [(w - 0.012) / cols, (h - legs - 0.024) / rows];
  for (let c = 0; c < cols; c++)
    for (let r = 0; r < rows; r++) {
      const x = -(w - 0.012) / 2 + cw * (c + 0.5);
      const y = legs + rh * (r + 0.5);
      front(kit, 'body', { x, y, w: cw, h: rh, z: d / 2 }, 'x');
      for (const s of cw > 0.45 ? [-1, 1] : [0]) knob(kit, x + s * cw * 0.27, y + rh * 0.12, d / 2);
    }
  kit.corners('legs', taper(cylinder(0.02, legs, 0.02), 0.6), { at: [w / 2 - 0.07, 0, d / 2 - 0.07], rot: [-0.1, 0, 0.1], grain: 'y' });
}

const BOOK_SLOTS = ['mat.paint.navy', 'mat.paint.terracotta', 'mat.paint.warmwhite', 'mat.paint.sage', 'mat.paint.charcoal', 'mat.paint.gray', 'mat.paint.warmwhite'];

/** Upright books from x0 to x1 standing on y, some stacked or leaning. */
export function bookRow(kit: Kit, x0: number, x1: number, y: number, z: number, maxH: number, seed: number): void {
  let x = x0;
  for (let i = 0; x < x1 - 0.045; i++) {
    const r = (k: number) => hash(seed * 31 + i * 7 + k);
    const t = 0.014 + r(1) * 0.026;
    const h = Math.min(maxH, 0.17 + r(2) * 0.1);
    const depth = 0.13 + r(3) * 0.04;
    const at = [x + t / 2, y + h / 2, z - depth / 2] as const;
    kit.add(BOOK_SLOTS[Math.floor(r(4) * BOOK_SLOTS.length)], box(t, h, depth, 0.002), { at });
    kit.add('mat.fixed.paper', box(t - 0.004, h - 0.001, depth - 0.006, 0.0005), { at: [at[0], at[1] + 0.0025, at[2] - 0.004] });
    x += t + 0.0008;
  }
}

function bookStack(kit: Kit, x: number, y: number, z: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const t = 0.018 + hash(seed + i) * 0.014;
    const turn = (hash(seed + i + 9) - 0.5) * 0.35;
    const [bw, bd] = [0.24 - i * 0.015, 0.17 - i * 0.008];
    kit.add(BOOK_SLOTS[Math.floor(hash(seed + i + 20) * BOOK_SLOTS.length)], box(bw, t, bd, 0.002), { at: [x, y + t / 2, z], rot: [0, turn, 0] });
    kit.add('mat.fixed.paper', box(bw - 0.004, t - 0.006, bd + 0.0006, 0.0005), { at: [x + 0.003, y + t / 2, z], rot: [0, turn, 0] });
    y += t;
  }
}

function bookcase(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 2.0);
  const t = 0.022;
  kit.pair('body', box(t, h, d, 0.002), { at: [w / 2 - t / 2, h / 2, 0], grain: 'y' });
  kit.add('body', box(w - t * 2, h - 0.02, 0.01), { at: [0, h / 2, -d / 2 + 0.008], grain: 'y' });
  const shelves = Math.round(h / 0.36);
  const step = (h - t - 0.05) / shelves;
  const inner = w - t * 2;
  kit.add('body', box(inner, 0.05, 0.018), { at: [0, 0.025, d / 2 - 0.03] });
  for (let i = 0; i <= shelves; i++) {
    const y = 0.05 + step * i;
    kit.add('body', box(inner, t, d - 0.006, 0.002), { at: [0, y + t / 2, 0] });
    if (i === shelves) break;
    const top = y + t;
    const room = step - t - 0.03;
    const [l, r] = [-inner / 2 + 0.012, inner / 2 - 0.012];
    const z = d / 2 - 0.05;
    const split = l + (r - l) * (0.35 + hash(i * 3 + 1) * 0.3);
    if (i % 3 === 0) {
      bookRow(kit, l, split, top, z, room, i + 1);
      bookStack(kit, (split + r) / 2 + 0.03, top, z - 0.1, 3, i + 4);
    } else if (i % 3 === 1) {
      bookRow(kit, split, r, top, z, room, i + 1);
      const v = 0.05 + hash(i) * 0.02;
      kit.add('mat.ceramic.white', turned([[0, 0], [v * 0.8, 0.002], [v, v * 1.2], [v * 0.55, v * 2.5], [v * 0.4, v * 3], [v * 0.5, v * 3.4], [v * 0.42, v * 3.4], [v * 0.3, v * 2.9]]), { at: [(l + split) / 2, top, z - 0.1] });
    } else bookRow(kit, l, l + (r - l) * 0.78, top, z, room, i + 1);
  }
}

/** Open wall shelf with hidden brackets. */
function wallShelf(kit: Kit, { w, d }: Spec): void {
  kit.add('body', box(w, 0.04, d, 0.003), { at: [0, 0.02, 0] });
}

function filingCabinet(kit: Kit, { w, d }: Spec): void {
  const h = 0.7;
  carcass(kit, 'body', w, h - 0.05, d, 0.05);
  kit.add('mat.fixed.rubber', box(w - 0.05, 0.05, d - 0.08), { at: [0, 0.025, 0] });
  for (const [y, fh] of [[0.215, 0.33], [0.46, 0.16], [0.62, 0.16]] as const) {
    front(kit, 'body', { x: 0, y, w: w - 0.004, h: fh, z: d / 2 });
    kit.add('handles', pipe([[-0.06, 0, 0], [-0.06, 0, 0.022], [0.06, 0, 0.022], [0.06, 0, 0]], 0.004, 0.012), { at: [0, y + fh / 2 - 0.045, d / 2] });
  }
  kit.add('handles', cylinder(0.008, 0.004, 0.008), { at: [w / 2 - 0.04, 0.66, d / 2], rot: [Math.PI / 2, 0, 0] });
}

export const storageBuilders = { wardrobe, drawerChest, bookcase, wallShelf, filingCabinet };

import { Vector3 } from 'three';
import { Bars } from './bars';
import type { Kit, Spec } from './kit';
import { box, cylinder, extrude, pipe, type P3 } from './shapes';

/** Goals, nets, masts, seats and other sports equipment. */

const NET = 'mat.fixed.net';
const STEEL = 'mat.steel.galvanised';

const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Netting stretched over four corners. */
function mesh(b: Bars, a0: P3, a1: P3, b0: P3, b1: P3, cell: number, cord = 0.005): void {
  const dist = (p: P3, q: P3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const n = Math.max(1, Math.round(Math.max(dist(a0, a1), dist(b0, b1)) / cell));
  const m = Math.max(1, Math.round(Math.max(dist(a0, b0), dist(a1, b1)) / cell));
  for (let i = 0; i <= n; i++) b.bar(mix(a0, a1, i / n), mix(b0, b1, i / n), cord);
  for (let i = 0; i <= m; i++) b.bar(mix(a0, b0, i / m), mix(a1, b1, i / m), cord);
}

/** Goal with its mouth to +Z. The goal line is the front edge of the footprint. */
function goal(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 2.44);
  const bar = w > 5 ? 0.06 : 0.04;
  const [x, z0, z1] = [w / 2 + bar, d / 2 - bar, -d / 2];
  const top = h + bar;
  const roof = Math.min(0.9, d * 0.5);
  kit.add('body', pipe([[-x, bar, z0], [-x, top, z0], [x, top, z0], [x, bar, z0]], bar, 0.02, 16));
  for (const s of [-1, 1]) kit.add(STEEL, pipe([[s * x, top, z0], [s * x, top - 0.05, z0 - roof], [s * x, 0.03, z1 + 0.05], [s * x, 0.03, z0]], 0.022, 0.12, 8));
  kit.add(STEEL, pipe([[-x, 0.03, z1 + 0.05], [x, 0.03, z1 + 0.05]], 0.022, 0.02, 8));
  const net = new Bars();
  const cell = w > 5 ? 0.24 : 0.16;
  const [tb, bb]: [number, number] = [z0 - roof, z1 + 0.05];
  mesh(net, [-x, top, z0], [x, top, z0], [-x, top - 0.05, tb], [x, top - 0.05, tb], cell);
  mesh(net, [-x, top - 0.05, tb], [x, top - 0.05, tb], [-x, 0.03, bb], [x, 0.03, bb], cell);
  for (const s of [-1, 1]) mesh(net, [s * x, top, z0], [s * x, top - 0.05, tb], [s * x, 0.03, z0], [s * x, 0.03, bb], cell);
  kit.add(NET, net.geometry());
}

/** Net between posts. `drop` = how far the netting hangs down from the top. */
function courtNet(kit: Kit, { w, num }: Spec): void {
  const [h, drop] = [num('height', 1.07), num('drop', 1.07)];
  for (const s of [-1, 1]) {
    kit.add('body', cylinder(0.04, h, 0.04, 0.006, 20), { at: [s * (w / 2 - 0.04), 0, 0] });
    kit.add('body', cylinder(0.12, 0.02, 0.12, 0.004, 20), { at: [s * (w / 2 - 0.04), 0, 0] });
  }
  const net = new Bars();
  const [x, low] = [w / 2 - 0.08, Math.max(0.03, h - drop)];
  mesh(net, [-x, h - 0.03, 0], [x, h - 0.03, 0], [-x, low, 0], [x, low, 0], drop > 1.05 ? 0.13 : 0.1, 0.004);
  kit.add('mat.fixed.rubber', net.geometry());
  kit.add('mat.lacquer.white', box(2 * x, 0.06, 0.012, 0.002), { at: [0, h - 0.02, 0] });
}

/** Free-standing basketball hoop, ring at 3.05 m over the front of the footprint. */
function hoop(kit: Kit, { d }: Spec): void {
  const back = -d / 2 + 0.25;
  const board = d / 2 - 0.63; // ring centre sits 0.375 in front of the board
  kit.add('body', box(1.1, 0.3, 0.5, 0.04), { at: [0, 0.15, back] });
  kit.add('body', pipe([[0, 0.2, back], [0, 2.5, back], [0, 3.2, back + 0.55], [0, 3.35, board - 0.06]], 0.075, 0.3, 14));
  kit.add('body', pipe([[0, 2.2, back], [0, 3.0, board - 0.06]], 0.04, 0.02, 10));
  kit.add('mat.lacquer.white', box(1.8, 1.05, 0.04, 0.006), { at: [0, 3.425, board] });
  const lines = new Bars();
  const frame = (w: number, h: number, y: number) => {
    for (const s of [-1, 1]) lines.box([(s * (w - 0.05)) / 2, y, board + 0.022], [0.05, h, 0.004]).box([0, y + (s * (h - 0.05)) / 2, board + 0.022], [w, 0.05, 0.004]);
  };
  frame(1.8, 1.05, 3.425);
  frame(0.59, 0.45, 3.29);
  kit.add('mat.fixed.rubber', lines.geometry());
  const ring = board + 0.375;
  const circle = (r: number, y: number, n = 20): P3[] => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI) * r, y, ring + Math.sin((i / n) * 2 * Math.PI) * r]);
  kit.add('ring', pipe(circle(0.235, 3.05), 0.01, 0.03, 8, true));
  kit.add('ring', box(0.12, 0.1, 0.16, 0.01), { at: [0, 3.03, board + 0.08] });
  const net = new Bars();
  const levels = [[0.225, 3.04], [0.18, 2.9], [0.15, 2.76], [0.16, 2.62]];
  for (let k = 0; k < 3; k++) {
    const [a, b] = [circle(levels[k][0], levels[k][1], 12), circle(levels[k + 1][0], levels[k + 1][1], 12)];
    for (let i = 0; i < 12; i++) net.bar(a[i], b[(i + 1) % 12], 0.006).bar(a[(i + 1) % 12], b[i], 0.006);
  }
  kit.add(NET, net.geometry());
}

/** Lighting mast, lamps aimed down at the front. */
function floodlight(kit: Kit, { num }: Spec): void {
  const h = num('height', 18);
  const rows = h > 25 ? 4 : 2;
  const cols = h > 25 ? 5 : 3;
  const r = h / 90;
  kit.add('base', box(r * 5, 0.3, r * 5, 0.03), { at: [0, 0.15, 0] });
  kit.add('body', cylinder(r, h, r * 0.45, 0.01, 20), { at: [0, 0.3, 0] });
  const frame = new Bars();
  const [w, y0] = [cols * 0.75, h - 0.6];
  const top = y0 + rows * 0.62;
  for (let i = 0; i < rows; i++) frame.box([0, y0 + (i + 0.5) * 0.62, 0.12], [w, 0.08, 0.08]);
  for (const s of [-1, 0, 1]) frame.box([(s * (w - 0.1)) / 2, (y0 + top) / 2, 0.08], [0.08, top - y0, 0.08]);
  kit.add('body', frame.geometry());
  for (let i = 0; i < rows; i++)
    for (let k = 0; k < cols; k++) {
      const at: P3 = [(k - (cols - 1) / 2) * 0.75, y0 + (i + 0.5) * 0.62, 0.32];
      kit.add('body', box(0.6, 0.46, 0.16, 0.02), { at, rot: [0.75, 0, 0] });
      kit.add('mat.fixed.highbay', box(0.54, 0.4, 0.02, 0.004), { at: [at[0], at[1] - 0.055, at[2] + 0.06], rot: [0.75, 0, 0] });
    }
}

/** Rows of tip-up seats on a terrace, front row towards +Z. Params: rows, rise. */
function seats(kit: Kit, { w, d, num }: Spec): void {
  const rows = Math.max(1, Math.round(num('rows', 1)));
  const rise = num('rise', 0.4);
  const going = d / rows;
  const n = Math.floor(w / 0.5 + 1e-6);
  const b = new Bars();
  // profile from the front edge of the seat round to its back; z towards the back
  const profile: [number, number][] = [[0.0, 0.37], [0.0, 0.42], [0.34, 0.4], [0.44, 0.78], [0.47, 0.77], [0.38, 0.35]];
  for (let r = 0; r < rows; r++) {
    const z = d / 2 - (r + 0.5) * going - going * 0.5 + 0.55;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 0.5;
      const p = (s: number, [back, y]: [number, number]) => new Vector3(x + s * 0.215, y + r * rise, z - back);
      profile.forEach((a, k) => {
        const c = profile[(k + 1) % profile.length];
        b.quad(p(-1, a), p(1, a), p(1, c), p(-1, c));
      });
      for (const s of [-1, 1]) {
        const q = s > 0 ? [0, 5, 2, 1] : [0, 1, 2, 5];
        const t = s > 0 ? [2, 5, 4, 3] : [2, 3, 4, 5];
        for (const f of [q, t]) b.quad(p(s, profile[f[0]]), p(s, profile[f[1]]), p(s, profile[f[2]]), p(s, profile[f[3]]));
      }
    }
  }
  kit.add('body', b.geometry());
  const legs = new Bars();
  for (let r = 0; r < rows; r++) legs.box([0, r * rise + 0.33, d / 2 - (r + 1) * going + 0.3], [n * 0.5, 0.05, 0.05]);
  for (let r = 0; r < rows; r++) for (let i = 0; i <= Math.ceil(n / 4); i++) legs.box([Math.min(i * 2, n * 0.5) - n * 0.25, r * rise + 0.165, d / 2 - (r + 1) * going + 0.3], [0.05, 0.33, 0.05], 'yY');
  kit.add(STEEL, legs.geometry());
}

/** Team shelter: bench under a curved clear roof, open to +Z. */
function dugout(kit: Kit, { w, d }: Spec): void {
  const n = Math.max(2, Math.round(w / 1.5));
  const arch = (x: number): P3[] => [[x, 0.02, -d / 2 + 0.05], [x, 1.5, -d / 2 + 0.05], [x, 2.1, -d / 2 + 0.4], [x, 2.2, d / 2 - 0.05]];
  for (let i = 0; i <= n; i++) kit.add('body', pipe(arch(-w / 2 + 0.03 + (i / n) * (w - 0.06)), 0.025, 0.3, 8));
  const pane: [number, number][] = [[-d / 2 + 0.06, 0.25], [-d / 2 + 0.06, 1.5], [-d / 2 + 0.2, 1.9], [-d / 2 + 0.5, 2.12], [d / 2 - 0.05, 2.21]];
  const sheet = pane.map(([z, y]) => [z, y] as [number, number]);
  const outline = [...sheet, ...sheet.toReversed().map(([z, y]) => [z + 0.006, y - 0.012] as [number, number])];
  kit.add('glass', extrude(outline, w - 0.06, 0).rotateY(-Math.PI / 2));
  kit.add('seat', box(w - 0.3, 0.05, 0.4, 0.02), { at: [0, 0.45, -d / 2 + 0.38] });
  kit.add('seat', box(w - 0.3, 0.4, 0.04, 0.02), { at: [0, 0.75, -d / 2 + 0.17], rot: [-0.12, 0, 0] });
  for (let i = 0; i < n; i++) kit.add('body', box(0.05, 0.43, 0.3), { at: [-w / 2 + (i + 0.5) * (w / n), 0.215, -d / 2 + 0.38] });
}

function cornerFlag(kit: Kit): void {
  kit.add('body', cylinder(0.018, 1.5, 0.014, 0.005, 12));
  kit.add('flag', extrude([[0, 0], [0.42, 0.14], [0, 0.3]], 0.006, 0), { at: [0.012, 1.18, 0] });
}

function stumps(kit: Kit): void {
  for (const x of [-0.096, 0, 0.096]) kit.add('body', cylinder(0.0175, 0.7, 0.0175, 0.008, 14), { at: [x, 0, 0], grain: 'y' });
  for (const s of [-1, 1]) kit.add('body', cylinder(0.008, 0.105, 0.008, 0.003, 10), { at: [s * 0.05 - 0.052, 0.708, 0], rot: [0, 0, -Math.PI / 2] });
}

function sightscreen(kit: Kit, { w }: Spec): void {
  const slats = new Bars();
  for (let i = 0; i < 18; i++) slats.box([0, 0.55 + i * 0.2, 0.05], [w, 0.17, 0.03]);
  kit.add('body', slats.geometry());
  const frame = new Bars();
  for (const s of [-1, -0.33, 0.33, 1]) {
    const x = s * (w / 2 - 0.1);
    frame.box([x, 2.05, 0], [0.08, 4.1, 0.06]).bar([x, 2.8, 0], [x, 0.15, -0.7], 0.06).box([x, 0.12, -0.2], [0.08, 0.08, 1.1]);
  }
  kit.add('frame', frame.geometry());
}

/** Floating line between two swimming lanes. Origin at the water. */
function laneRope(kit: Kit, { w }: Spec): void {
  const n = Math.round(w / 0.3);
  const [a, b] = [new Bars(), new Bars()];
  for (let i = 0; i < n; i++) (i < 16 || i >= n - 16 || i % 8 < 4 ? a : b).box([-w / 2 + (i + 0.5) * (w / n), 0.055, 0], [w / n - 0.02, 0.11, 0.11]);
  kit.add('body', a.geometry());
  if (!b.empty) kit.add('mat.lacquer.white', b.geometry());
}

/** Starting block, the swimmer dives towards +Z. */
function startBlock(kit: Kit, { w, d }: Spec): void {
  kit.add('body', extrude([[-d / 2, 0], [-d / 2 + 0.1, 0.62], [d / 2, 0.55], [d / 2 - 0.15, 0]], w * 0.6, 0.02).rotateY(-Math.PI / 2));
  kit.add('top', box(w, 0.05, d, 0.015), { at: [0, 0.65, 0], rot: [0.1, 0, 0] });
  kit.add(STEEL, pipe([[-0.2, 0.3, d / 2 - 0.06], [-0.2, 0.36, d / 2 + 0.04], [0.2, 0.36, d / 2 + 0.04], [0.2, 0.3, d / 2 - 0.06]], 0.014, 0.03, 10));
}

export const sportBuilders = { goal, courtNet, hoop, floodlight, seats, dugout, cornerFlag, stumps, sightscreen, laneRope, startBlock };

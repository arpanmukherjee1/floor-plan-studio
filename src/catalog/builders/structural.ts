import type { Kit, Spec } from './kit';
import { box, cylinder, extrude, lathe, pipe, type P2 } from './shapes';

/** Parts of the building placed as items. Slots: body, treads, handles, glass. */

function column(kit: Kit, { w, d, num }: Spec): void {
  const h = num('height', 2.7);
  const r = Math.min(w, d) / 2;
  kit.add('body', box(r * 2, 0.06, r * 2, 0.004), { at: [0, 0.03, 0] });
  kit.add('body', lathe([[r * 0.96, 0.06], [r * 0.99, 0.075], [r * 0.99, 0.09], [r * 0.86, 0.12], [r * 0.8, 0.14], [r * 0.8, h - 0.13], [r * 0.86, h - 0.11], [r * 0.98, h - 0.07], [r * 0.98, h - 0.05]], 64));
  kit.add('body', box(r * 2, 0.05, r * 2, 0.004), { at: [0, h - 0.025, 0] });
}

/** Closed staircase climbing from +Z (front) to -Z: string boards, painted risers, wooden treads. */
function stairs(kit: Kit, { w, d, num }: Spec): void {
  const rise = num('rise', 2.7);
  const n = Math.max(5, Math.round(rise / 0.19));
  const [step, run] = [rise / n, d / n];
  const tread = 0.032;
  const string: P2[] = [[d / 2, 0]];
  for (let i = 0; i < n; i++) string.push([d / 2 - run * i, step * (i + 1) - tread], [d / 2 - run * (i + 1), step * (i + 1) - tread]);
  string.push([-d / 2, Math.max(0, rise - step * 3)], [d / 2 - run * 3, 0]);
  // outline is in (z, y): turn it to face sideways
  const board = extrude(string.map(([z, y]) => [-z, y] as const), 0.03, 0.002);
  for (const s of [-1, 1]) kit.add('body', board, { at: [s * (w / 2 - 0.015), 0, 0], rot: [0, Math.PI / 2, 0] });
  for (let i = 0; i < n; i++) {
    const z = d / 2 - run * i;
    kit.add('body', box(w - 0.06, step - tread, 0.018, 0.002), { at: [0, step * i + (step - tread) / 2, z - 0.012] });
    kit.add('treads', box(w, tread, run + 0.028, 0.007), { at: [0, step * (i + 1) - tread / 2, z - run / 2 + 0.014] });
  }
}

/** Floating treads on a steel spine with a glass balustrade. */
function openStairs(kit: Kit, { w, d, num }: Spec): void {
  const rise = num('rise', 2.7);
  const n = Math.max(5, Math.round(rise / 0.19));
  const [step, run] = [rise / n, d / n];
  for (let i = 0; i < n; i++) kit.add('treads', box(w, 0.06, run + 0.04, 0.006), { at: [0, step * (i + 1) - 0.03, d / 2 - run * (i + 0.5)] });
  const slope = Math.atan2(rise - step, d - run);
  const length = Math.hypot(rise - step, d - run) - 0.12;
  kit.pair('body', box(0.05, 0.16, length, 0.004), { at: [w * 0.22, (rise + step) / 2 - 0.16, 0], rot: [slope, 0, 0] });
  // balustrade follows the pitch
  const x = w / 2 - 0.02;
  const [z0, z1] = [d / 2 - run * 0.4, -d / 2 + run * 0.4];
  const y = (z: number) => step + ((d / 2 - z) / d) * (rise - step);
  const pane: P2[] = [[-z0, y(z0) + 0.02], [-z1, y(z1) + 0.02], [-z1, y(z1) + 0.88], [-z0, y(z0) + 0.88]];
  kit.add('glass', extrude(pane, 0.012, 0.001), { at: [x, 0, 0], rot: [0, Math.PI / 2, 0] });
  kit.add('handles', pipe([[x, y(z0) + 0.9, z0 + 0.03], [x, y(z1) + 0.9, z1 - 0.03]], 0.021));
}

/** Balustrade: glass between slim posts, round handrail. */
function railing(kit: Kit, { w, num }: Spec): void {
  const h = num('height', 1.0);
  const bays = Math.max(1, Math.round(w / 1.2));
  const bw = w / bays;
  for (let i = 0; i <= bays; i++) {
    const x = -w / 2 + 0.02 + (i / bays) * (w - 0.04);
    kit.add('body', cylinder(0.018, h - 0.02, 0.018), { at: [x, 0, 0] });
    kit.add('body', cylinder(0.04, 0.008, 0.039), { at: [x, 0, 0] });
  }
  for (let i = 0; i < bays; i++) kit.add('glass', box(bw - 0.09, h - 0.17, 0.01, 0.002), { at: [-w / 2 + bw * (i + 0.5), 0.08 + (h - 0.17) / 2, 0] });
  kit.add('body', pipe([[-w / 2, h, 0], [w / 2, h, 0]], 0.021));
}

export const structuralBuilders = { column, stairs, openStairs, railing };

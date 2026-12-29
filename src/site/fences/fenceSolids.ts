import type { FenceRun, MaterialDef, Vec2, Vec3 } from '../../types/model';
import { lerp } from '../../geometry/vec';
import { GROUND_Y } from '../constants';
import { fenceLayout } from '../geometry/fence';
import { seeded } from '../geometry/random';
import type { SolidBuilder } from '../mesh/solid';
import { boardOffset, grainRunsUp } from '../mesh/timber';

/** Timber and masonry fences, piece by piece. */

const square = (c: Vec2, size: number, angle: number): Vec2[] => {
  const h = size / 2;
  const cos = Math.cos(angle) * h;
  const sin = Math.sin(angle) * h;
  return [
    { x: c.x - cos + sin, y: c.y - sin - cos },
    { x: c.x + cos + sin, y: c.y + sin - cos },
    { x: c.x + cos - sin, y: c.y + sin + cos },
    { x: c.x - cos - sin, y: c.y - sin + cos },
  ];
};

export function buildPosts(b: SolidBuilder, fence: FenceRun, size: number, extra = 0.02): void {
  for (const p of fenceLayout(fence.points).posts) b.prism(square(p.at, size, p.angle), GROUND_Y - 0.1, GROUND_Y + fence.height + extra, 0.004);
}

interface PlankUv {
  u: number;
  v: number;
  /** Texture turned a quarter, so grain follows the board. */
  turned: boolean;
}

/** Board standing on edge between two plan points, `side` metres off that line. */
function plank(b: SolidBuilder, from: Vec2, to: Vec2, side: number, thickness: number, y0: number, y1: number, uv: PlankUv, point = 0): void {
  const l = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const dx = (to.x - from.x) / l;
  const dy = (to.y - from.y) / l;
  const at = (t: number, y: number, s: number): Vec3 => ({ x: from.x + dx * t - dy * s, y, z: from.y + dy * t + dx * s });
  const m = (t: number, y: number): [number, number] => (uv.turned ? [y + uv.u, t + uv.v] : [t + uv.u, y - y0 + uv.v]);
  const s0 = side - thickness / 2;
  const s1 = side + thickness / 2;
  // outline in the board's own plane; pickets get a pointed top
  const outline: [number, number][] = point
    ? [[0, y0], [l, y0], [l, y1 - point], [l / 2, y1], [0, y1 - point]]
    : [[0, y0], [l, y0], [l, y1], [0, y1]];
  const uvs = (p: [number, number][]) => p.map(([t, y]) => m(t, y));
  for (let i = 1; i + 1 < outline.length; i++) {
    const tri: [number, number][] = [outline[0], outline[i], outline[i + 1]];
    const [p, q, r] = tri;
    b.triangle(at(p[0], p[1], s1), at(q[0], q[1], s1), at(r[0], r[1], s1), uvs(tri));
    b.triangle(at(p[0], p[1], s0), at(r[0], r[1], s0), at(q[0], q[1], s0), uvs([p, r, q]));
  }
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    const [pu, pv] = m(p[0], p[1]);
    const [qu, qv] = m(q[0], q[1]);
    const w = thickness;
    b.quad(at(p[0], p[1], s0), at(q[0], q[1], s0), at(q[0], q[1], s1), at(p[0], p[1], s1), [
      [pu, pv],
      [qu, qv],
      [qu, qv + w],
      [pu, pv + w],
    ]);
  });
}

/** Modern screen: narrow horizontal slats in front of slim metal posts. */
export function buildSlats(b: SolidBuilder, fence: FenceRun, def?: MaterialDef): void {
  const r = seeded('slats');
  const slat = 0.068;
  const rows = Math.max(1, Math.round((fence.height - 0.06) / (slat + 0.018)));
  const pitch = (fence.height - 0.06) / rows;
  for (const panel of fenceLayout(fence.points).panels)
    for (let i = 0; i < rows; i++) {
      const y0 = GROUND_Y + 0.06 + i * pitch;
      const gap = 0.003 / panel.length;
      plank(b, lerp(panel.from, panel.to, gap), lerp(panel.from, panel.to, 1 - gap), 0.042, 0.02, y0, y0 + pitch - 0.018, { ...boardOffset(def, i, r), turned: grainRunsUp(def) });
    }
}

/** Garden picket fence: posts, two rails and pointed pales. */
export function buildPicket(b: SolidBuilder, fence: FenceRun, def?: MaterialDef): void {
  const r = seeded('picket');
  const uv = (upright: boolean) => ({ ...boardOffset(def, 0, r), turned: upright !== grainRunsUp(def) });
  const { posts, panels } = fenceLayout(fence.points);
  for (const p of posts) {
    b.prism(square(p.at, 0.09, p.angle), GROUND_Y - 0.1, GROUND_Y + fence.height + 0.03, 0.004);
    b.prism(square(p.at, 0.12, p.angle), GROUND_Y + fence.height + 0.03, GROUND_Y + fence.height + 0.06, 0.012);
  }
  for (const panel of panels) {
    for (const at of [0.22, 0.75])
      plank(b, panel.from, panel.to, 0, 0.035, GROUND_Y + fence.height * at - 0.035, GROUND_Y + fence.height * at + 0.035, uv(false));
    const free = panel.length - 0.09;
    const n = Math.max(1, Math.round(free / 0.125));
    for (let i = 0; i < n; i++) {
      const c = 0.045 + (free * (i + 0.5)) / n;
      plank(b, lerp(panel.from, panel.to, (c - 0.036) / panel.length), lerp(panel.from, panel.to, (c + 0.036) / panel.length), 0.028, 0.02, GROUND_Y + 0.05, GROUND_Y + fence.height, uv(true), 0.05);
    }
  }
}

/** Garden wall and the stones that cap it. */
export function buildMasonry(b: SolidBuilder, fence: FenceRun, part: 'wall' | 'coping'): void {
  const w = part === 'wall' ? 0.1 : 0.135;
  const top = GROUND_Y + fence.height;
  for (const [i, a] of fence.points.slice(0, -1).entries()) {
    const c = fence.points[i + 1];
    const l = Math.hypot(c.x - a.x, c.y - a.y);
    if (l < 0.05) continue;
    const ex = ((c.x - a.x) / l) * w;
    const ey = ((c.y - a.y) / l) * w;
    const from = { x: a.x - ex, y: a.y - ey };
    const to = { x: c.x + ex, y: c.y + ey };
    if (part === 'wall') {
      const outline = [
        { x: from.x + ey, y: from.y - ex },
        { x: to.x + ey, y: to.y - ex },
        { x: to.x - ey, y: to.y + ex },
        { x: from.x - ey, y: from.y + ex },
      ];
      b.prism(outline, GROUND_Y - 0.1, top - 0.05);
      continue;
    }
    const n = Math.max(1, Math.round((l + 2 * w) / 0.9));
    for (let k = 0; k < n; k++) b.beam(lerp(from, to, k / n + 0.0015), lerp(from, to, (k + 1) / n - 0.0015), 2 * w, top - 0.05, top, 0.006, { u: k * 0.4, v: k * 0.7 });
  }
}


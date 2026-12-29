import type { Vec2 } from '../../types/model';
import { dist, lerp, normalize, sub } from '../../geometry/vec';
import { GROUND_Y } from '../constants';
import type { FacadeOpening } from '../geometry/facadeOpenings';
import type { SolidBuilder } from '../mesh/solid';

/** Pieces added to the outside of the walls: plinth, surrounds and lintels. */

const PLINTH = { top: 0.2, depth: 0.018 };
const EMBED = 0.01; // m every piece reaches into the wall

/** Box on the facade: `t0..t1` along the wall from the opening's centre, `depth` proud of it. */
function block(b: SolidBuilder, o: FacadeOpening, t0: number, t1: number, y0: number, y1: number, depth: number, bevel = 0.003, u = 0): void {
  const at = (t: number, s: number): Vec2 => ({ x: o.at.x + o.along.x * t + o.out.x * s, y: o.at.y + o.along.y * t + o.out.y * s });
  const outline = [at(t0, depth), at(t1, depth), at(t1, -EMBED), at(t0, -EMBED)];
  b.prism(outline, y0, y1, bevel, { u, v: y0 });
  b.flat(outline, y0, {}, [], true);
}

/** Base course round the house, broken at doors. */
export function buildPlinth(b: SolidBuilder, outline: Vec2[], openings: FacadeOpening[], reveal: number): void {
  outline.forEach((a, i) => {
    const c = outline[(i + 1) % outline.length];
    const l = dist(a, c);
    if (l < 0.05) return;
    const d = normalize(sub(c, a));
    const out = { x: d.y, y: -d.x };
    const gaps = openings
      .filter((o) => o.y0 < PLINTH.top && Math.abs((o.at.x - a.x) * out.x + (o.at.y - a.y) * out.y) < 0.01 && Math.abs(o.out.x - out.x) + Math.abs(o.out.y - out.y) < 0.01)
      .map((o) => ({ t: (o.at.x - a.x) * d.x + (o.at.y - a.y) * d.y, half: o.width / 2 + reveal }))
      .sort((p, q) => p.t - q.t);
    // runs reach past convex corners by their own depth, which closes them
    let from = -PLINTH.depth;
    for (const to of [...gaps, null]) {
      const end = to ? to.t - to.half : l + PLINTH.depth;
      if (end - from > 0.02) {
        const p = lerp(a, c, from / l);
        const q = lerp(a, c, end / l);
        const at = (e: Vec2, s: number) => ({ x: e.x + out.x * s, y: e.y + out.y * s });
        b.prism([at(p, PLINTH.depth), at(q, PLINTH.depth), at(q, -EMBED), at(p, -EMBED)], GROUND_Y - 0.15, PLINTH.top, 0.008, { u: from + i * 1.7 });
      }
      if (to) from = to.t + to.half;
    }
  });
}

/** Raised band round the top and sides of an opening; the stone sill closes a window below. */
export function buildSurround(b: SolidBuilder, o: FacadeOpening, elevation: number, width: number, depth: number): void {
  const w = o.width / 2;
  const door = o.y0 < 0.05;
  const y0 = elevation + (door ? (elevation > 0.05 ? 0 : GROUND_Y) : o.y0);
  const y1 = elevation + o.y1;
  block(b, o, -w - width, -w, y0, y1, depth, 0, 0);
  block(b, o, w, w + width, y0, y1, depth, 0, 0.7);
  block(b, o, -w - width, w + width, y1, y1 + width, depth, 0.003, 0.3);
}

const BRICK = { width: 0.065, height: 0.21, joint: 0.01, depth: 0.006 };

/** Course of bricks standing on end over an opening. `mortar` is the bed they sit in. */
export function buildLintel(bricks: SolidBuilder[], mortar: SolidBuilder, o: FacadeOpening, elevation: number, wallTop: number): void {
  const y0 = elevation + o.y1;
  const y1 = Math.min(y0 + BRICK.height, wallTop - 0.005);
  if (y1 - y0 < 0.08) return;
  const n = Math.round((o.width + 0.22) / (BRICK.width + BRICK.joint));
  const pitch = (o.width + 0.22) / n;
  const w = (n * pitch) / 2;
  block(mortar, o, -w, w, y0, y1 + BRICK.joint * 0.5, 0.0015, 0);
  for (let i = 0; i < n; i++) {
    const t = -w + pitch * i + BRICK.joint / 2;
    const tone = bricks[(i * 7 + (i % 3) * 2) % bricks.length];
    block(tone, o, t, t + pitch - BRICK.joint, y0 + 0.002, y1, BRICK.depth, 0.002, i * 0.37);
  }
}

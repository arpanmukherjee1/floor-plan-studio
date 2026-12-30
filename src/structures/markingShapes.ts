import type { SurfaceMarking, Vec2 } from '../types/model';

/** Painted lines as flat strips. Shared by the 3D view and tests; no three.js. */

/** Four corners of a piece of line, in order round it. */
export type Strip = [Vec2, Vec2, Vec2, Vec2];

const unit = (a: Vec2, b: Vec2): Vec2 => {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
};

/** Strips along the centre line, mitred where it bends. */
function solid(points: Vec2[], closed: boolean, width: number): Strip[] {
  const n = points.length;
  const h = width / 2;
  const sides = points.map((p, i): [Vec2, Vec2] => {
    const prev = closed || i > 0 ? points[(i + n - 1) % n] : undefined;
    const next = closed || i < n - 1 ? points[(i + 1) % n] : undefined;
    const d0 = prev ? unit(prev, p) : unit(p, next!);
    const d1 = next ? unit(p, next) : d0;
    let [mx, my] = [-(d0.y + d1.y), d0.x + d1.x];
    const l = Math.hypot(mx, my);
    if (l < 0.2) [mx, my] = [-d1.y, d1.x]; // turns back on itself: no mitre
    else [mx, my] = [mx / l, my / l];
    const k = h / Math.max(0.35, mx * -d1.y + my * d1.x);
    return [{ x: p.x + mx * k, y: p.y + my * k }, { x: p.x - mx * k, y: p.y - my * k }];
  });
  return Array.from({ length: closed ? n : n - 1 }, (_, i) => {
    const [a, b] = [sides[i], sides[(i + 1) % n]];
    return [a[0], b[0], b[1], a[1]];
  });
}

/** Cuts a line into dashes as long as the gaps between them. */
export function dashes(points: Vec2[], closed: boolean, dash: number): Vec2[][] {
  const line = closed ? [...points, points[0]] : points;
  const total = line.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - line[i].x, p.y - line[i].y), 0);
  const count = Math.max(1, Math.round((total / dash + (closed ? 0 : 1)) / 2)); // an open line starts and ends with a dash
  const step = total / (closed ? count * 2 : count * 2 - 1);
  const out: Vec2[][] = [];
  let [walked, k] = [0, 0];
  let piece: Vec2[] = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    while ((k + 1) * step < walked + l - 1e-6) {
      const t = ((k + 1) * step - walked) / l;
      const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      if (k % 2 === 0) out.push([...piece, p]);
      piece = [p];
      k++;
    }
    walked += l;
    piece.push(b);
  }
  if (k % 2 === 0) out.push(piece);
  return out;
}

export function lineStrips(m: Pick<SurfaceMarking, 'points' | 'closed' | 'width' | 'dash'>): Strip[] {
  if (m.points.length < 2) return [];
  if (!m.dash) return solid(m.points, m.closed && m.points.length > 2, m.width);
  return dashes(m.points, m.closed, m.dash).flatMap((p) => solid(p, false, m.width));
}

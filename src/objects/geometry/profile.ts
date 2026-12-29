import type { Vec2 } from '../../types/model';

/**
 * 2D outline maths for turned (lathe) and extruded parts: curves through points, rounded corners,
 * insets. A point stored twice in a row marks a sharp corner that smoothing must not round.
 */

const EPS = 1e-6;
const same = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS;
const mix = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** An editable profile point: `corner` is what the doubled point in storage means. */
export interface ProfilePoint extends Vec2 {
  corner: boolean;
}

export function decodeProfile(points: Vec2[]): ProfilePoint[] {
  const out: ProfilePoint[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && same(last, p)) last.corner = true;
    else out.push({ x: p.x, y: p.y, corner: false });
  }
  return out;
}

export function encodeProfile(points: ProfilePoint[]): Vec2[] {
  return points.flatMap(({ x, y, corner }) => (corner ? [{ x, y }, { x, y }] : [{ x, y }]));
}

/**
 * Smooth curve through the points (level 0 = straight lines, 1..3 = finer curves).
 * Open profiles keep their end points; corners split the curve.
 */
export function smoothProfile(points: Vec2[], level: number, closed: boolean): Vec2[] {
  const pts = decodeProfile(points);
  if (level <= 0 || pts.length < 3) return pts.map(({ x, y }) => ({ x, y }));
  const steps = 2 ** (level + 1);
  const n = pts.length;
  const at = (i: number) => pts[((i % n) + n) % n];
  const out: Vec2[] = [];
  const spans = closed ? n : n - 1;
  for (let i = 0; i < spans; i++) {
    const b = at(i), c = at(i + 1);
    const a = b.corner || (!closed && i === 0) ? b : at(i - 1);
    const d = c.corner || (!closed && i === n - 2) ? c : at(i + 2);
    for (let k = 0; k < steps; k++) out.push(centripetal(a, b, c, d, k / steps));
  }
  if (!closed) out.push({ x: at(n - 1).x, y: at(n - 1).y });
  return out;
}

/** Centripetal Catmull-Rom between b and c: passes through the points without overshooting loops. */
function centripetal(a: Vec2, b: Vec2, c: Vec2, d: Vec2, t: number): Vec2 {
  const dBC = Math.sqrt(dist(b, c));
  if (dBC < EPS) return { x: b.x, y: b.y };
  const dAB = Math.sqrt(dist(a, b)) || dBC;
  const dCD = Math.sqrt(dist(c, d)) || dBC;
  const tangent = (k: 'x' | 'y') => {
    const straight = c[k] - b[k];
    const m1 = same(a, b) ? straight : straight + dBC * ((b[k] - a[k]) / dAB - (c[k] - a[k]) / (dAB + dBC));
    const m2 = same(c, d) ? straight : straight + dBC * ((d[k] - c[k]) / dCD - (d[k] - b[k]) / (dBC + dCD));
    const p = 2 * (b[k] - c[k]) + m1 + m2;
    const q = -3 * (b[k] - c[k]) - 2 * m1 - m2;
    return ((p * t + q) * t + m1) * t + b[k];
  };
  return { x: tangent('x'), y: tangent('y') };
}

/** Round every corner with an arc of `radius`, limited by the length of the edges that meet there. */
export function filletPolyline(points: Vec2[], radius: number, closed: boolean, segments = 4): Vec2[] {
  const n = points.length;
  if (radius <= EPS || n < 3) return points;
  const out: Vec2[] = [];
  points.forEach((p, i) => {
    if (!closed && (i === 0 || i === n - 1)) return void out.push(p);
    const a = points[(i + n - 1) % n], b = points[(i + 1) % n];
    const la = dist(a, p), lb = dist(b, p);
    if (la < EPS || lb < EPS) return void out.push(p);
    const cos = ((a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y)) / (la * lb);
    const angle = Math.acos(Math.max(-1, Math.min(1, cos)));
    if (Math.PI - angle < 0.2) return void out.push(p); // nearly straight
    // an edge shared by two corners can only give half its length to each
    const roomA = !closed && i === 1 ? la : la / 2, roomB = !closed && i === n - 2 ? lb : lb / 2;
    const cut = Math.min(radius / Math.tan(angle / 2), roomA, roomB);
    const s = mix(p, a, cut / la), e = mix(p, b, cut / lb);
    const w = Math.sin(angle / 2); // rational quadratic = exact circular arc
    for (let k = 0; k <= segments; k++) {
      const t = k / segments, u = 1 - t;
      const d = u * u + 2 * u * t * w + t * t;
      out.push({
        x: (u * u * s.x + 2 * u * t * w * p.x + t * t * e.x) / d,
        y: (u * u * s.y + 2 * u * t * w * p.y + t * t * e.y) / d,
      });
    }
  });
  return out.filter((p, i) => i === 0 || !same(p, out[i - 1]));
}

export function signedArea(loop: Vec2[]): number {
  let s = 0;
  loop.forEach((p, i) => {
    const q = loop[(i + 1) % loop.length];
    s += p.x * q.y - q.x * p.y;
  });
  return s / 2;
}

/** Move a counter-clockwise loop inwards by `d`, keeping one output point per input point. */
export function insetLoop(loop: Vec2[], d: number): Vec2[] {
  const n = loop.length;
  return loop.map((p, i) => {
    const a = loop[(i + n - 1) % n], b = loop[(i + 1) % n];
    const e1 = unit(p.x - a.x, p.y - a.y), e2 = unit(b.x - p.x, b.y - p.y);
    const nx = -e1.y - e2.y, ny = e1.x + e2.x;
    const l2 = nx * nx + ny * ny;
    const k = l2 < 0.2 ? 0 : Math.min(2, 2 / l2); // miter, limited at very sharp corners
    return { x: p.x + nx * k * d, y: p.y + ny * k * d };
  });
}

function unit(x: number, y: number): Vec2 {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
}

/** Rounded rectangle in 0..1 space, the usual start for tops, seats and panels. */
export function roundedRect(w: number, h: number, r: number, segments = 6): Vec2[] {
  const box = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
  return filletPolyline(box, r, true, segments).map((p) => ({ x: p.x / w, y: p.y / h }));
}

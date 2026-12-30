import type { OpeningKind, Vec2 } from '../../types/model';
import type { PageText, Primitive } from '../types';

/** Made-up plans with known measurements, drawn by code in several drafting styles. Metres. */

export interface TestWall {
  a: [number, number];
  b: [number, number];
  t: number;
}

export interface TestOpening {
  wall: number;
  kind: OpeningKind;
  /** Middle, along the wall from `a`. */
  at: number;
  width: number;
  flipHinge?: boolean;
  flipFacing?: boolean;
}

export interface TestPlan {
  name: string;
  walls: TestWall[];
  openings: TestOpening[];
  rooms: { name: string; at: [number, number] }[];
  /** Outlines that are not walls: x, y, width, depth. */
  furniture: [number, number, number, number][];
  /** Ends of the outer dimension chains. */
  dimensions: { along: 'x' | 'y'; at: number; stops: number[] }[];
}

export type DrawStyle = 'solid' | 'hollow' | 'hatched' | 'grey';

const w = (ax: number, ay: number, bx: number, by: number, t: number): TestWall => ({ a: [ax, ay], b: [bx, by], t });

export const FLAT: TestPlan = {
  name: 'three-room flat',
  walls: [w(0, 0, 9, 0, 0.3), w(9, 0, 9, 7, 0.3), w(0, 7, 9, 7, 0.3), w(0, 0, 0, 7, 0.3), w(5, 0, 5, 7, 0.12), w(5, 3.2, 9, 3.2, 0.12)],
  openings: [
    { wall: 0, kind: 'window', at: 2.4, width: 1.8 },
    { wall: 0, kind: 'window', at: 7, width: 1.4 },
    { wall: 1, kind: 'window', at: 5, width: 1.2 },
    { wall: 2, kind: 'door', at: 3.6, width: 0.95, flipFacing: true },
    { wall: 3, kind: 'window', at: 4.5, width: 1.5 },
    { wall: 4, kind: 'door', at: 2.2, width: 0.8, flipHinge: true },
    { wall: 4, kind: 'door', at: 4.6, width: 0.8, flipFacing: true },
  ],
  rooms: [{ name: 'Living room', at: [2.5, 3.4] }, { name: 'Bedroom', at: [7.4, 1.9] }, { name: 'Bathroom', at: [7.4, 5.2] }],
  furniture: [[6.5, 0.4, 1.6, 1], [0.3, 1, 0.9, 2.2], [1.4, 5.2, 1.6, 0.9], [7.9, 5.9, 0.7, 0.5]],
  dimensions: [{ along: 'x', at: -1.1, stops: [0, 5, 9] }, { along: 'y', at: -1.1, stops: [0, 7] }],
};

export const L_HOUSE: TestPlan = {
  name: 'L-shaped house',
  walls: [
    w(0, 0, 11, 0, 0.36), w(11, 0, 11, 4.5, 0.36), w(6, 4.5, 11, 4.5, 0.36), w(6, 4.5, 6, 9, 0.36), w(0, 9, 6, 9, 0.36), w(0, 0, 0, 9, 0.36),
    w(4, 0, 4, 4.5, 0.15), w(0, 4.5, 6, 4.5, 0.15), w(7.6, 0, 7.6, 4.5, 0.15),
  ],
  openings: [
    { wall: 0, kind: 'window', at: 2, width: 1.2 },
    { wall: 0, kind: 'window', at: 5.8, width: 1.2 },
    { wall: 0, kind: 'window', at: 9.3, width: 2 },
    { wall: 5, kind: 'window', at: 6.8, width: 1.6 },
    { wall: 4, kind: 'window', at: 2.8, width: 2.4 },
    { wall: 3, kind: 'door', at: 1.4, width: 1 },
    { wall: 6, kind: 'door', at: 3.6, width: 0.8 },
    { wall: 7, kind: 'door', at: 1.2, width: 0.8, flipFacing: true },
    { wall: 7, kind: 'door', at: 5, width: 0.9 },
    { wall: 8, kind: 'door', at: 1.1, width: 0.8, flipHinge: true, flipFacing: true },
  ],
  rooms: [{ name: 'Kitchen', at: [2, 2.2] }, { name: 'Hall', at: [5.8, 2.2] }, { name: 'Bedroom', at: [9.3, 2.4] }, { name: 'Living room', at: [3, 6.8] }],
  furniture: [[0.2, 0.2, 0.6, 3], [8.4, 2.4, 1.6, 1.8], [0.8, 7.6, 2.2, 0.9]],
  dimensions: [{ along: 'x', at: -1.2, stops: [0, 4, 7.6, 11] }, { along: 'y', at: -1.2, stops: [0, 4.5, 9] }],
};

export const APARTMENT: TestPlan = {
  name: 'six rooms on a corridor',
  walls: [
    w(0, 0, 12, 0, 0.25), w(12, 0, 12, 8.4, 0.25), w(0, 8.4, 12, 8.4, 0.25), w(0, 0, 0, 8.4, 0.25),
    w(0, 3.6, 12, 3.6, 0.1), w(0, 4.8, 12, 4.8, 0.1), w(4, 0, 4, 3.6, 0.1), w(7.5, 0, 7.5, 3.6, 0.1), w(5, 4.8, 5, 8.4, 0.1), w(8.2, 4.8, 8.2, 8.4, 0.1),
  ],
  openings: [
    { wall: 0, kind: 'window', at: 2, width: 1.5 },
    { wall: 0, kind: 'window', at: 5.7, width: 1.5 },
    { wall: 0, kind: 'window', at: 9.8, width: 1.8 },
    { wall: 2, kind: 'window', at: 2.4, width: 2.4 },
    { wall: 2, kind: 'window', at: 6.6, width: 0.6 },
    { wall: 2, kind: 'window', at: 10.2, width: 1.5 },
    { wall: 3, kind: 'door', at: 4.2, width: 0.9, flipFacing: true },
    { wall: 4, kind: 'door', at: 3.3, width: 0.8, flipFacing: true },
    { wall: 4, kind: 'door', at: 4.7, width: 0.8, flipFacing: true, flipHinge: true },
    { wall: 4, kind: 'door', at: 8.3, width: 0.8, flipFacing: true },
    { wall: 5, kind: 'opening', at: 2.5, width: 1.2 },
    { wall: 5, kind: 'door', at: 5.8, width: 0.7 },
    { wall: 5, kind: 'door', at: 9.2, width: 0.8, flipHinge: true },
  ],
  rooms: [
    { name: 'Bedroom 1', at: [2, 1.7] }, { name: 'Bedroom 2', at: [5.8, 1.7] }, { name: 'Study', at: [9.8, 1.7] }, { name: 'Corridor', at: [6.5, 4.2] },
    { name: 'Living room', at: [2.4, 6.6] }, { name: 'Bathroom', at: [6.9, 6.8] }, { name: 'Kitchen', at: [10.2, 6.6] },
  ],
  furniture: [[0.3, 0.4, 2, 1.6], [4.3, 0.3, 1, 2], [8.5, 0.3, 1.4, 0.7], [0.3, 5.6, 0.9, 2.2], [11.2, 5, 0.6, 3], [5.2, 7.5, 1.7, 0.7]],
  dimensions: [{ along: 'x', at: -1, stops: [0, 4, 7.5, 12] }, { along: 'y', at: -1, stops: [0, 3.6, 4.8, 8.4] }],
};

/** Places plan metres on a page: page = metres * k + shift. */
export interface PlanSheet {
  /** Page units per metre. */
  k: number;
  x: number;
  y: number;
  /** Thin line width in page units. */
  line: number;
}

export function drawTestPlan(plan: TestPlan, style: DrawStyle, sheet: PlanSheet, { clutter = true } = {}): { prims: Primitive[]; texts: PageText[] } {
  const prims: Primitive[] = [];
  const texts: PageText[] = [];
  const { k, line } = sheet;
  const at = (x: number, y: number): [number, number] => [x * k + sheet.x, y * k + sheet.y];
  const box = (x0: number, y0: number, x1: number, y1: number, grow: number, grey: number) => {
    const [a, b] = at(Math.min(x0, x1), Math.min(y0, y1));
    const [c, d] = at(Math.max(x0, x1), Math.max(y0, y1));
    prims.push({ kind: 'fill', grey, rings: [[a - grow, b - grow, c + grow, b - grow, c + grow, d + grow, a - grow, d + grow]] });
  };
  const stroke = (points: [number, number][], closed = false, width = line) => prims.push({ kind: 'line', points: points.flatMap(([x, y]) => at(x, y)), closed, width, grey: 0 });

  // wall pieces between the openings, running on into the corners
  const pieces = plan.walls.flatMap((wall, i) => {
    const f = frame(wall);
    const joint = (p: [number, number]) => Math.min(wall.t, Math.max(0, ...plan.walls.filter((o) => o !== wall && onWall(o, p)).map((o) => o.t))) / 2;
    const cuts = plan.openings.filter((o) => o.wall === i).sort((p, q) => p.at - q.at);
    const stops = [-joint(wall.a), ...cuts.flatMap((o) => [o.at - o.width / 2, o.at + o.width / 2]), f.length + joint(wall.b)];
    return Array.from({ length: stops.length / 2 }, (_, j) => ({ from: f.point(stops[j * 2], -wall.t / 2), to: f.point(stops[j * 2 + 1], wall.t / 2) }));
  });
  const all = (grow: number, grey: number) => pieces.forEach((p) => box(p.from.x, p.from.y, p.to.x, p.to.y, grow, grey));
  if (style === 'solid') all(0, 0);
  else {
    all(line / 2, 0);
    all(-line / 2, style === 'grey' ? 190 : 255);
    if (style === 'hatched') for (const p of pieces) for (const h of hatch(p.from, p.to, 0.09)) stroke(h);
  }

  for (const o of plan.openings) {
    const wall = plan.walls[o.wall];
    const f = frame(wall);
    const [p, q] = [o.at - o.width / 2, o.at + o.width / 2];
    if (o.kind === 'window') {
      const offsets = style === 'solid' ? [-wall.t / 2, 0, wall.t / 2] : [-wall.t / 2, -wall.t / 9, wall.t / 9, wall.t / 2];
      for (const d of offsets) stroke([xy(f.point(p, d)), xy(f.point(q, d))]);
    }
    if (o.kind === 'door') {
      const side = o.flipFacing ? -1 : 1;
      const [hinge, tip] = o.flipHinge ? [q, p] : [p, q];
      const face = (side * wall.t) / 2;
      stroke([xy(f.point(hinge, face)), xy(f.point(hinge, face + side * o.width))]);
      const arc = Array.from({ length: 19 }, (_, i) => {
        const a = (i / 18) * (Math.PI / 2);
        return xy(f.point(hinge + (tip - hinge) * Math.cos(a), face + side * o.width * Math.sin(a)));
      });
      stroke(arc, false, line * 0.7);
    }
  }
  if (!clutter) return { prims, texts };

  for (const [x, y, fw, fd] of plan.furniture) stroke([[x, y], [x + fw, y], [x + fw, y + fd], [x, y + fd]], true);
  const text = (value: string, x: number, y: number, height: number, angle = 0) => {
    const [px, py] = at(x, y);
    texts.push({ text: value, at: { x: px, y: py }, height: height * k, width: value.length * height * k * 0.55, angle });
  };
  for (const r of plan.rooms) text(r.name, r.at[0], r.at[1], 0.22);
  for (const d of plan.dimensions) {
    const p = (s: number, off = 0): [number, number] => (d.along === 'x' ? [s, d.at + off] : [d.at + off, s]);
    stroke([p(d.stops[0]), p(d.stops.at(-1)!)], false, line * 0.6);
    d.stops.forEach((s, i) => {
      stroke([p(s, -0.12), p(s, 0.5)], false, line * 0.6);
      if (i) {
        const [x, y] = p((s + d.stops[i - 1]) / 2, -0.17);
        text((s - d.stops[i - 1]).toFixed(2), x, y, 0.2, d.along === 'x' ? 0 : -Math.PI / 2);
      }
    });
  }
  return { prims, texts };
}

/** Little strokes where the text goes, for pictures without a text layer. */
export function scribble(texts: PageText[], line: number): Primitive[] {
  return texts.flatMap((t) => {
    const n = t.text.length;
    const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
    const step = t.width / n;
    const at = (x: number, y: number) => [t.at.x + x * c - y * s, t.at.y + x * s + y * c];
    return Array.from({ length: n }, (_, i): Primitive => {
      const x = (i - n / 2) * step;
      const [h, w0] = [t.height * 0.35, step * 0.7];
      const shape = [[0, h], [0, -h], [w0, -h], [w0 * (i % 2), 0], [w0, h]].slice(0, 3 + (t.text.charCodeAt(i) % 3));
      return { kind: 'line', points: shape.flatMap(([a, b]) => at(x + a, b)), closed: false, width: line, grey: 0 };
    });
  });
}

const xy = (p: Vec2): [number, number] => [p.x, p.y];

export function frame(wall: TestWall) {
  const [dx, dy] = [wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]];
  const length = Math.hypot(dx, dy);
  const u = { x: dx / length, y: dy / length };
  return { length, point: (along: number, off: number): Vec2 => ({ x: wall.a[0] + u.x * along - u.y * off, y: wall.a[1] + u.y * along + u.x * off }) };
}

function onWall(wall: TestWall, [x, y]: [number, number]): boolean {
  return x >= Math.min(wall.a[0], wall.b[0]) - 1e-6 && x <= Math.max(wall.a[0], wall.b[0]) + 1e-6 && y >= Math.min(wall.a[1], wall.b[1]) - 1e-6 && y <= Math.max(wall.a[1], wall.b[1]) + 1e-6;
}

/** 45° lines clipped to a box. */
function hatch(p: Vec2, q: Vec2, step: number): [number, number][][] {
  const [x0, x1, y0, y1] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
  const out: [number, number][][] = [];
  for (let c = Math.ceil((x0 + y0) / step) * step; c < x1 + y1; c += step) {
    const from = Math.max(x0, c - y1);
    const to = Math.min(x1, c - y0);
    if (to > from) out.push([[from, c - from], [to, c - to]]);
  }
  return out;
}

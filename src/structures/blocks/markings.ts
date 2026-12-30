import type { Vec2 } from '../../types/model';
import { at, rect, type NewMarking } from '../layout';

/** Lines painted on the ground. Everything is drawn in a frame round the origin, x along the length of the pitch. */

export interface Paint {
  width: number;
  color?: string;
}

const WHITE = '#f4f4f0';

export class Lines {
  readonly list: NewMarking[] = [];
  constructor(private paint: Paint) {}

  private add(name: string, points: Vec2[], closed: boolean, patch: Partial<NewMarking> = {}): this {
    const clean = points.map((p) => at(+p.x.toFixed(4), +p.y.toFixed(4)));
    this.list.push({ name, points: clean, closed, filled: false, width: this.paint.width, color: this.paint.color ?? WHITE, ...patch });
    return this;
  }

  line(name: string, a: Vec2, b: Vec2, patch?: Partial<NewMarking>): this {
    return this.add(name, [a, b], false, patch);
  }
  path(name: string, points: Vec2[], patch?: Partial<NewMarking>): this {
    return this.add(name, points, false, patch);
  }
  /** Outline whose outer edge is the given rectangle, as sports measure their pitches. */
  box(name: string, x0: number, y0: number, x1: number, y1: number, patch: Partial<NewMarking> = {}): this {
    const h = (patch.width ?? this.paint.width) / 2;
    return this.add(name, rect(Math.min(x0, x1) + h, Math.min(y0, y1) + h, Math.max(x0, x1) - h, Math.max(y0, y1) - h), true, patch);
  }
  /** Three sides of a box standing on the line x = `x0`. */
  bay(name: string, x0: number, x1: number, halfWidth: number, patch: Partial<NewMarking> = {}): this {
    const h = this.paint.width / 2;
    const x = x1 - Math.sign(x1 - x0) * h;
    return this.add(name, [at(x0, h - halfWidth), at(x, h - halfWidth), at(x, halfWidth - h), at(x0, halfWidth - h)], false, patch);
  }
  circle(name: string, c: Vec2, r: number, patch: Partial<NewMarking> = {}): this {
    return this.add(name, arc(c, r, 0, 360).slice(0, -1), true, patch);
  }
  /** Angles in degrees, 0 = +x, turning towards +y. */
  arc(name: string, c: Vec2, r: number, from: number, to: number, patch?: Partial<NewMarking>): this {
    return this.add(name, arc(c, r, from, to), false, patch);
  }
  spot(name: string, c: Vec2, r: number, patch: Partial<NewMarking> = {}): this {
    return this.add(name, arc(c, r, 0, 360).slice(0, -1), true, { filled: true, width: 0, ...patch });
  }
  area(name: string, points: Vec2[], color: string): this {
    return this.add(name, points, true, { filled: true, width: 0, color });
  }
  /** The same drawn at both ends: `half` works towards +x and is mirrored through the centre. */
  bothEnds(half: (l: Lines) => void): this {
    const one = new Lines(this.paint);
    half(one);
    for (const m of one.list) this.list.push(m, { ...m, points: m.points.map((p) => at(-p.x || 0, -p.y || 0)) });
    return this;
  }
}

/** Points along an arc, fine enough to look round when standing on it. */
export function arc(c: Vec2, r: number, from: number, to: number): Vec2[] {
  const n = Math.max(4, Math.ceil((Math.abs(to - from) / 360) * Math.min(144, Math.max(24, r * 14))));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + (i / n) * (to - from)) * Math.PI) / 180;
    return at(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
  });
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/** IFAB Law 1. Lines are 12 cm wide and belong to the areas they bound. */
export function footballLines(length = 105, width = 68): NewMarking[] {
  const w = 0.12;
  const l = new Lines({ width: w });
  const [x, y] = [length / 2, width / 2];
  l.box('Touch and goal lines', -x, -y, x, y);
  l.line('Halfway line', at(0, -y), at(0, y));
  l.circle('Centre circle', at(0, 0), 9.15 - w / 2);
  l.spot('Centre mark', at(0, 0), 0.11);
  const half = deg(Math.acos((16.5 - 11) / 9.15));
  l.bothEnds((e) => {
    e.bay('Penalty area', x, x - 16.5, 20.16);
    e.bay('Goal area', x, x - 5.5, 9.16);
    e.spot('Penalty mark', at(x - 11, 0), 0.11);
    e.arc('Penalty arc', at(x - 11, 0), 9.15 - w / 2, 180 - half, 180 + half);
    e.arc('Corner arc', at(x, y), 1 - w / 2, 180, 270);
    e.arc('Corner arc', at(x, -y), 1 - w / 2, 90, 180);
  });
  return l.list;
}

/** FIBA: 28 x 15 m inside the boundary lines, lines 5 cm. */
export function basketballLines(length = 28, width = 15, color = WHITE): NewMarking[] {
  const w = 0.05;
  const l = new Lines({ width: w, color });
  const [x, y] = [length / 2, width / 2];
  l.box('Boundary', -x - w, -y - w, x + w, y + w);
  l.line('Centre line', at(0, -y - 0.15), at(0, y + 0.15));
  l.circle('Centre circle', at(0, 0), 1.8 - w / 2);
  l.bothEnds((e) => {
    e.bay('Restricted area', x, x - 5.8, 2.45);
    e.arc('Free-throw semicircle', at(x - 5.8 + w / 2, 0), 1.8 - w / 2, 90, 270);
    const hoop = at(x - 1.575, 0);
    const r = 6.75 - w / 2;
    const side = y - 0.9 - w / 2;
    const a = deg(Math.asin(side / r));
    e.path('Three-point line', [at(x, side), ...arc(hoop, r, 180 - a, 180 + a), at(x, -side)]);
    e.arc('No-charge semicircle', hoop, 1.25 + w / 2, 90, 270);
  });
  return l.list;
}

/** ITF: 23.77 x 10.97 m to the outside of the lines. */
export function tennisLines(): NewMarking[] {
  const l = new Lines({ width: 0.05 });
  const [x, y] = [11.885, 5.485];
  l.box('Doubles court', -x, -y, x, y);
  for (const s of [-1, 1]) l.line('Singles sideline', at(-x, s * (4.115 - 0.025)), at(x, s * (4.115 - 0.025)));
  l.line('Centre service line', at(-6.4, 0), at(6.4, 0));
  l.bothEnds((e) => {
    e.line('Service line', at(6.4 - 0.025, -4.115), at(6.4 - 0.025, 4.115));
    e.line('Centre mark', at(x - 0.15, 0), at(x, 0));
  });
  return l.list;
}

/** FIVB: 18 x 9 m, attack lines 3 m from the net. */
export function volleyballLines(): NewMarking[] {
  const l = new Lines({ width: 0.05 });
  l.box('Boundary', -9, -4.5, 9, 4.5);
  l.line('Centre line', at(0, -4.5), at(0, 4.5));
  l.bothEnds((e) => e.line('Attack line', at(3 - 0.025, -4.5), at(3 - 0.025, 4.5)));
  return l.list;
}

/** BWF: 13.4 x 6.1 m, lines 4 cm. */
export function badmintonLines(): NewMarking[] {
  const l = new Lines({ width: 0.04 });
  const [x, y, h] = [6.7, 3.05, 0.02];
  l.box('Boundary', -x, -y, x, y);
  for (const s of [-1, 1]) l.line('Singles sideline', at(-x, s * (2.59 - h)), at(x, s * (2.59 - h)));
  l.bothEnds((e) => {
    e.line('Short service line', at(1.98 + h, -y), at(1.98 + h, y));
    e.line('Long service line for doubles', at(x - 0.76 - h, -y), at(x - 0.76 - h, y));
    e.line('Centre line', at(1.98, 0), at(x, 0));
  });
  return l.list;
}

/** Line at distance r from a goal mouth: quarter circles round the posts joined by a straight. */
const aroundGoal = (x: number, halfMouth: number, r: number, cut = 90): Vec2[] => [
  ...arc(at(x, halfMouth), r, 180 - cut, 180),
  ...arc(at(x, -halfMouth), r, 180, 180 + cut),
];

/** IHF: 40 x 20 m, goal area 6 m, free-throw line 9 m. */
export function handballLines(): NewMarking[] {
  const l = new Lines({ width: 0.05 });
  l.box('Boundary', -20, -10, 20, 10);
  l.line('Centre line', at(0, -10), at(0, 10));
  l.bothEnds((e) => {
    e.path('Goal area line', aroundGoal(20, 1.5, 6 - 0.025));
    // the 9 m line meets the sideline before it meets the goal line
    e.path('Free-throw line', aroundGoal(20, 1.5, 9 - 0.025, deg(Math.asin((10 - 1.5) / 8.975))), { dash: 0.15 });
    e.line('Seven-metre line', at(13.025, -0.5), at(13.025, 0.5));
    e.line('Goalkeeper line', at(16.025, -0.075), at(16.025, 0.075));
    e.line('Goal line', at(20 - 0.04, -1.5), at(20 - 0.04, 1.5), { width: 0.08 });
  });
  return l.list;
}

/** FIH: 91.40 x 55 m, lines 7.5 cm. */
export function hockeyLines(): NewMarking[] {
  const w = 0.075;
  const l = new Lines({ width: w });
  const [x, y] = [45.7, 27.5];
  l.box('Side and back lines', -x, -y, x, y);
  l.line('Centre line', at(0, -y), at(0, y));
  l.bothEnds((e) => {
    e.line('23 m line', at(x - 22.9 + w / 2, -y), at(x - 22.9 + w / 2, y));
    e.path('Shooting circle', aroundGoal(x, 1.83, 14.63 - w / 2));
    e.path('Broken circle', aroundGoal(x, 1.83, 19.63 - w / 2), { dash: 0.3 });
    e.spot('Penalty spot', at(x - 6.4 - w, 0), 0.075);
    for (const d of [5, 10]) for (const s of [-1, 1]) e.line('Penalty corner mark', at(x, s * (1.83 + d)), at(x + 0.3, s * (1.83 + d)));
  });
  return l.list;
}

/** MCC Laws: pitch 20.12 x 3.05 m; creases measured from the middle stump. */
export function cricketLines(radius: number): NewMarking[] {
  const l = new Lines({ width: 0.05 });
  l.bothEnds((e) => {
    const x = 10.06;
    e.line('Bowling crease', at(x, -1.32), at(x, 1.32));
    e.line('Popping crease', at(x - 1.22, -1.83), at(x - 1.22, 1.83));
    for (const s of [-1, 1]) e.line('Return crease', at(x - 1.22, s * 1.32), at(x + 1.22, s * 1.32));
  });
  const r = 27.43;
  l.list.push({ ...new Lines({ width: 0.18 }).path('Fielding circle', [...arc(at(10.06, 0), r, -90, 90), ...arc(at(-10.06, 0), r, 90, 270), at(10.06, -r)], { dash: 0.6 }).list[0] });
  l.circle('Boundary', at(0, 0), radius, { width: 0.1 });
  return l.list;
}

export const TRACK = { straight: 84.39, radius: 36.5, lane: 1.22, line: 0.05 };

/** Oval at a distance from the inner edge of the track, anticlockwise as runners go. */
export function trackOval(offset: number, points = 48): Vec2[] {
  const r = TRACK.radius + offset;
  const h = TRACK.straight / 2;
  const bend = (c: Vec2, from: number) =>
    Array.from({ length: points + 1 }, (_, i) => {
      const a = ((from + (i / points) * 180) * Math.PI) / 180;
      return at(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r);
    });
  return [...bend(at(h, 0), -90), ...bend(at(-h, 0), 90)];
}

/** Length once round lane 1..n, on the measuring line: 30 cm from the kerb in lane 1, 20 cm from the line outside it. */
export function lapLength(lane: number): number {
  const d = lane === 1 ? 0.3 : (lane - 1) * TRACK.lane + 0.2;
  return 2 * TRACK.straight + 2 * Math.PI * (TRACK.radius + d);
}

/** World Athletics standard 400 m track. Runners start at the end of the southern straight and run towards -y first at +x. */
export function trackLines(lanes: number): NewMarking[] {
  const l = new Lines({ width: TRACK.line });
  for (let i = 0; i <= lanes; i++) l.list.push(...new Lines({ width: TRACK.line }).path(i ? `Lane ${i} line` : 'Kerb', trackOval(i * TRACK.lane)).list.map((m) => ({ ...m, closed: true })));
  const h = TRACK.straight / 2;
  const [r0, r1] = [TRACK.radius, TRACK.radius + lanes * TRACK.lane];
  l.line('Finish line', at(h, r0), at(h, r1));
  // staggered 400 m starts round the first bend; 100 m start on an extended home straight
  for (let lane = 2; lane <= lanes; lane++) {
    const r = TRACK.radius + (lane - 1) * TRACK.lane;
    const a = 90 - deg((lapLength(lane) - lapLength(1)) / (r + 0.2));
    l.path(`400 m start, lane ${lane}`, [r, r + TRACK.lane].map((q) => at(h + Math.cos((a * Math.PI) / 180) * q, Math.sin((a * Math.PI) / 180) * q)));
  }
  l.line('100 m start', at(h - 100, r0), at(h - 100, r1));
  for (let i = 1; i <= lanes; i++) l.line('Home straight', at(h - 100, r0 + i * TRACK.lane), at(-h, r0 + i * TRACK.lane));
  l.line('Home straight', at(h - 100, r0), at(-h, r0));
  return l.list;
}

/** Lane lines on the floor of a swimming pool, ending 2 m from the walls in a T. */
export function laneLines(length: number, lanes: number, laneWidth: number): NewMarking[] {
  const l = new Lines({ width: 0.25, color: '#1d3f6e' });
  for (let i = 0; i < lanes; i++) {
    const y = (i - (lanes - 1) / 2) * laneWidth;
    l.line(`Lane ${i + 1}`, at(-length / 2 + 2, y), at(length / 2 - 2, y));
    for (const s of [-1, 1]) l.line(`Lane ${i + 1}`, at(s * (length / 2 - 2), y - 0.5), at(s * (length / 2 - 2), y + 0.5));
  }
  return l.list;
}

/** Diagonal hazard or no-parking hatch inside a rectangle. */
export function hatch(name: string, x0: number, y0: number, x1: number, y1: number, color: string, gap = 0.9): NewMarking[] {
  const l = new Lines({ width: 0.12, color });
  l.box(name, x0, y0, x1, y1);
  const [w, h] = [x1 - x0, y1 - y0];
  for (let d = gap; d < w + h - 0.1; d += gap) l.line(name, at(x0 + Math.min(d, w), y0 + Math.max(0, d - w)), at(x0 + Math.max(0, d - h), y0 + Math.min(d, h)));
  return l.list;
}

/** Arrow painted on a lane, pointing along `turnDeg` (0 = +x). */
export function arrow(c: Vec2, turnDeg: number, size = 3, color = WHITE): NewMarking {
  const a = (turnDeg * Math.PI) / 180;
  const shape = [[-0.5, -0.05], [0.1, -0.05], [0.1, -0.16], [0.5, 0], [0.1, 0.16], [0.1, 0.05], [-0.5, 0.05]];
  return new Lines({ width: 0, color }).area('Arrow', shape.map(([x, y]) => at(c.x + (x * Math.cos(a) - y * Math.sin(a)) * size, c.y + (x * Math.sin(a) + y * Math.cos(a)) * size)), color).list[0];
}

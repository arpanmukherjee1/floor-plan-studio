import type { Vec2 } from '../../types/model';
import { dot, perp } from '../../geometry/vec';
import { median, type WallFace } from './wallFaces';

/**
 * Turns wall faces into walls: two faces back to back become one wall with a measured thickness, a lone face
 * gets an assumed one behind it, stretches on the same line join up, and ends meet at corners so that room
 * detection finds closed loops.
 */

export interface FoundWall {
  /** Unit normal of the wall line; `d` is the centreline's distance along it. */
  normal: Vec2;
  along: Vec2;
  d: number;
  from: number;
  to: number;
  thickness: number;
  measured: boolean;
  faces: WallFace[];
}

const MAX_THICKNESS = 0.5;
const ASSUMED_THICKNESS = 0.2; // outer walls, seen from inside only
const SAME_LINE = 0.05;
const JOIN_GAP = 0.45; // about one wall thickness, e.g. where a partition meets an outer wall
const CORNER_REACH = 0.5;
const HIDDEN_CORNER_REACH = 1.8; // two loose ends pointing at the same unseen corner

export function buildWalls(faces: WallFace[]): FoundWall[] {
  const walls = joinCollinear([...pairFaces(faces)]);
  closeCorners(walls);
  closeHiddenCorners(walls);
  return walls.filter((w) => w.to - w.from > 0.35);
}

/** A face re-expressed on another wall line's axes. */
function onAxes(f: WallFace, normal: Vec2, along: Vec2): { d: number; from: number; to: number; side: 1 | -1 } {
  const side = dot(f.normal, normal) > 0 ? 1 : -1;
  const flip = dot(f.along, along) > 0 ? 1 : -1;
  const ends = [f.from * flip, f.to * flip];
  return { d: f.d * side, from: Math.min(...ends), to: Math.max(...ends), side };
}

const overlap = (a: { from: number; to: number }, b: { from: number; to: number }) => Math.min(a.to, b.to) - Math.max(a.from, b.from);

function pairFaces(faces: WallFace[]): FoundWall[] {
  const group = faces.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  faces.forEach((a, i) =>
    faces.forEach((b, j) => {
      if (j <= i || dot(a.normal, b.normal) > -0.998) return;
      const o = onAxes(b, a.normal, a.along);
      const thickness = a.d - o.d; // solid lies behind both faces
      if (thickness > 0.03 && thickness < MAX_THICKNESS && overlap(a, o) > 0.3) group[root(j)] = root(i);
    }),
  );
  const groups = new Map<number, WallFace[]>();
  faces.forEach((f, i) => groups.set(root(i), [...(groups.get(root(i)) ?? []), f]));

  return [...groups.values()].map((members) => {
    // give opposite directions the same axes, so collinear walls compare directly
    const n = members[0].normal;
    const angle = Math.atan2(n.y, n.x);
    const normal = angle > -Math.PI / 4 + 1e-6 && angle <= (Math.PI * 3) / 4 + 1e-6 ? n : { x: -n.x, y: -n.y };
    const along = perp(normal);
    const on = members.map((f) => ({ ...onAxes(f, normal, along), length: f.to - f.from }));
    const mean = (side: 1 | -1) => {
      const of = on.filter((f) => f.side === side);
      const length = of.reduce((s, f) => s + f.length, 0);
      return length ? of.reduce((s, f) => s + f.d * f.length, 0) / length : undefined;
    };
    const front = mean(1);
    const back = mean(-1);
    const measured = front !== undefined && back !== undefined;
    const thickness = measured ? Math.max(0.05, Math.round((front - back) * 100) / 100) : ASSUMED_THICKNESS;
    const d = measured ? (front + back) / 2 : front !== undefined ? front - thickness / 2 : back! + thickness / 2;
    return {
      normal,
      along,
      d,
      from: Math.min(...on.map((f) => f.from)),
      to: Math.max(...on.map((f) => f.to)),
      thickness,
      measured,
      faces: members,
    };
  });
}

/** One wall per line: the outer wall of two neighbouring rooms is seen in two stretches. */
function joinCollinear(walls: FoundWall[]): FoundWall[] {
  const out: FoundWall[] = [];
  for (const w of walls.sort((a, b) => a.from - b.from)) {
    const host = out.find((o) => {
      if (dot(o.normal, w.normal) < 0.999 || Math.abs(o.d - w.d) > SAME_LINE || o.measured !== w.measured) return false;
      return w.from - o.to < JOIN_GAP && sameSide(o, w);
    });
    if (!host) {
      out.push(w);
      continue;
    }
    const a = host.to - host.from;
    const b = w.to - w.from;
    host.d = (host.d * a + w.d * b) / (a + b);
    host.thickness = Math.round(((host.thickness * a + w.thickness * b) / (a + b)) * 100) / 100;
    host.to = Math.max(host.to, w.to);
    host.faces = [...host.faces, ...w.faces];
  }
  return out;
}

function sameSide(a: FoundWall, b: FoundWall): boolean {
  return a.measured || Math.sign(dot(a.faces[0].normal, a.normal)) === Math.sign(dot(b.faces[0].normal, b.normal));
}

/** Run every end to the centreline of the wall it meets. */
function closeCorners(walls: FoundWall[]): void {
  for (let pass = 0; pass < 2; pass++)
    for (const w of walls) {
      let start: number | null = null;
      let end: number | null = null;
      for (const o of walls) {
        const det = w.normal.x * o.normal.y - w.normal.y * o.normal.x;
        if (o === w || Math.abs(det) < 0.4) continue;
        const p = crossing(w, o);
        const t = dot(p, w.along);
        const r = dot(p, o.along);
        const reach = CORNER_REACH + (w.thickness + o.thickness) / 4;
        if (r < o.from - reach || r > o.to + reach) continue;
        if (Math.abs(t - w.from) < reach && (start === null || Math.abs(t - w.from) < Math.abs(start - w.from))) start = t;
        if (Math.abs(t - w.to) < reach && (end === null || Math.abs(t - w.to) < Math.abs(end - w.to))) end = t;
      }
      if (start !== null) w.from = start;
      if (end !== null) w.to = end;
    }
}

/** Does this end of the wall lie on another wall? */
function isLoose(w: FoundWall, end: 'from' | 'to', walls: FoundWall[]): boolean {
  const p = pointAt(w, w[end]);
  return !walls.some((o) => {
    const t = dot(p, o.along);
    return o !== w && Math.abs(dot(p, o.normal) - o.d) < 0.01 && t > o.from - 0.01 && t < o.to + 0.01;
  });
}

/** True when neither end touches another wall, like a glimpse of the hallway through a door. */
export const isIsolated = (w: FoundWall, walls: FoundWall[]) => isLoose(w, 'from', walls) && isLoose(w, 'to', walls);

/** Corners behind a cupboard: extend loose ends to where the two walls would meet, nearest pairs first. */
function closeHiddenCorners(walls: FoundWall[]): void {
  type Join = { a: FoundWall; ea: 'from' | 'to'; ta: number; b: FoundWall; eb: 'from' | 'to'; tb: number; gap: number };
  const joins: Join[] = [];
  const extension = (w: FoundWall, end: 'from' | 'to', t: number) => (end === 'to' ? t - w.to : w.from - t);
  const loose = walls.flatMap((w) => (['from', 'to'] as const).filter((e) => isLoose(w, e, walls)).map((e) => ({ w, e })));
  for (const { w: a, e: ea } of loose) {
    for (const b of walls) {
      if (a === b || Math.abs(a.normal.x * b.normal.y - a.normal.y * b.normal.x) < 0.4) continue;
      const p = crossing(a, b);
      const ta = dot(p, a.along);
      const tb = dot(p, b.along);
      const ga = extension(a, ea, ta);
      if (ga < -0.3 || ga > HIDDEN_CORNER_REACH) continue;
      const eb = Math.abs(tb - b.from) < Math.abs(tb - b.to) ? 'from' : 'to';
      const gb = Math.max(0, extension(b, eb, tb));
      const otherIsLoose = loose.some((l) => l.w === b && l.e === eb);
      if (gb > (otherIsLoose ? HIDDEN_CORNER_REACH : 0.01)) continue;
      joins.push({ a, ea, ta, b, eb, tb, gap: Math.abs(ga) + gb });
    }
  }
  for (const j of joins.sort((p, q) => p.gap - q.gap)) {
    if (!isLoose(j.a, j.ea, walls)) continue;
    j.a[j.ea] = j.ta;
    if (extension(j.b, j.eb, j.tb) > 0) j.b[j.eb] = j.tb;
  }
}

/** Where two wall lines cross. Computed in a fixed order so both walls get the very same point. */
export function crossing(a: Pick<FoundWall, 'normal' | 'd'>, b: Pick<FoundWall, 'normal' | 'd'>): Vec2 {
  const [p, q] = a.normal.x < b.normal.x || (a.normal.x === b.normal.x && a.d < b.d) ? [a, b] : [b, a];
  const det = p.normal.x * q.normal.y - p.normal.y * q.normal.x;
  return {
    x: (p.d * q.normal.y - q.d * p.normal.y) / det,
    y: (p.normal.x * q.d - q.normal.x * p.d) / det,
  };
}

/** Point on the centreline at distance `t` along the wall. */
export const pointAt = (w: FoundWall, t: number): Vec2 => ({
  x: w.normal.x * w.d + w.along.x * t,
  y: w.normal.y * w.d + w.along.y * t,
});

/** 1 for a wall seen from both sides up to the ceiling, lower with less evidence. */
export function wallConfidence(w: FoundWall): number {
  const seen = Math.min(1, w.faces.reduce((s, f) => s + (f.to - f.from) * (f.tall ? 1 : 0.5), 0) / (w.to - w.from));
  return Math.min(1, 0.35 + 0.5 * seen + (w.measured ? 0.1 : 0) + (w.to - w.from > 1 ? 0.05 : -0.1));
}

export const medianThickness = (walls: FoundWall[]) => median(walls.filter((w) => w.measured).map((w) => w.thickness));

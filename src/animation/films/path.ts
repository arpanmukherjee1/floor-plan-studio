import { resolveCollision, wallCollisionSegments, type CollSeg } from '../../geometry/collision';
import type { Building, Film, FilmShot } from '../../types/model';
import { BODY } from './plan';

/** From the camera points of a shot to a smooth flight. Pure maths. */

type V3 = [number, number, number];
export interface CameraPose {
  position: V3;
  target: V3;
}

const PER_LEG = 32; // samples between two camera points
const LOWEST = 0.3; // m above the ground
const RAMP = 0.3; // share of the shot spent getting up to speed, and again slowing down
const TURNING = 0.35; // how much a metre of looking elsewhere counts against a metre of flying

/** 0..1 -> 0..1 with a steady middle and soft ends. */
export function glide(u: number): number {
  const x = Math.min(1, Math.max(0, u));
  const top = 1 / (1 - RAMP);
  if (x < RAMP) return (top * x * x) / (2 * RAMP);
  if (x > 1 - RAMP) return 1 - (top * (1 - x) ** 2) / (2 * RAMP);
  return top * (x - RAMP / 2);
}

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Centripetal Catmull-Rom: passes through every point without loops or overshoot at uneven spacing. */
function curve(points: V3[], leg: number, t: number): V3 {
  const at = (i: number): V3 => {
    if (points[i]) return points[i];
    return i < 0 ? lerp3(points[0], points[1], -1) : lerp3(points[points.length - 2], points[points.length - 1], 2);
  };
  const [p0, p1, p2, p3] = [at(leg - 1), at(leg), at(leg + 1), at(leg + 2)];
  const knot = (a: V3, b: V3) => Math.max(1e-4, Math.sqrt(dist3(a, b)));
  if (dist3(p1, p2) < 1e-6) return p1;
  const t1 = knot(p0, p1);
  const t2 = t1 + knot(p1, p2);
  const t3 = t2 + knot(p2, p3);
  const x = t1 + (t2 - t1) * t;
  const a1 = lerp3(p0, p1, x / t1);
  const a2 = lerp3(p1, p2, (x - t1) / (t2 - t1));
  const a3 = lerp3(p2, p3, (x - t2) / (t3 - t2));
  return lerp3(lerp3(a1, a2, x / t2), lerp3(a2, a3, (x - t1) / (t3 - t1)), t);
}

function solidAt(building: Building): (y: number) => CollSeg[] {
  const storeys = building.floors.map((f) => ({ from: f.elevation, to: f.elevation + Math.max(f.height, ...f.walls.map((w) => w.height)), segs: wallCollisionSegments(f.walls, f.openings) }));
  return (y) => storeys.find((s) => y >= s.from && y < s.to)?.segs ?? [];
}

/** Move points out of walls and off the ground, then iron out the kinks that leaves. */
function keepClear(points: V3[], building: Building): V3[] {
  const solid = solidAt(building);
  let moved = false;
  const push = (p: V3): V3 => {
    const y = Math.max(LOWEST, p[1]);
    const q = resolveCollision({ x: p[0], y: p[2] }, BODY, solid(y), 3);
    if (y !== p[1] || Math.hypot(q.x - p[0], q.y - p[2]) > 1e-4) moved = true;
    return [q.x, y, q.y];
  };
  let out = points.map(push);
  for (let pass = 0; moved && pass < 6; pass++)
    out = out.map((p, i) => (i && i < out.length - 1 ? push(lerp3(p, lerp3(out[i - 1], out[i + 1], 0.5), 0.5)) : p));
  return out;
}

export type Flight = (u: number) => CameraPose;

export function flight(shot: Pick<FilmShot, 'camera'>, building: Building): Flight {
  const { camera } = shot;
  if (camera.length < 2) {
    const [position] = keepClear([camera[0].position], building);
    return () => ({ position, target: camera[0].target });
  }
  const legs = camera.length - 1;
  const positions = camera.map((c) => c.position);
  const targets = camera.map((c) => c.target);
  const spots = Array.from({ length: legs * PER_LEG + 1 }, (_, i) => {
    const leg = Math.min(legs - 1, Math.floor(i / PER_LEG));
    return { leg, t: i / PER_LEG - leg };
  });
  const path = keepClear(spots.map(({ leg, t }) => curve(positions, leg, t)), building);
  const look = spots.map(({ leg, t }) => curve(targets, leg, t));
  // even speed, counting turns too, or a pan from one spot would take no time
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + dist3(path[i], path[i - 1]) + TURNING * dist3(look[i], look[i - 1]));
  const total = lengths[lengths.length - 1];
  return (u) => {
    if (total < 1e-6) return { position: path[0], target: look[0] };
    const want = glide(u) * total;
    let i = lengths.findIndex((l) => l >= want);
    if (i < 1) i = i < 0 ? lengths.length - 1 : 1;
    const t = (want - lengths[i - 1]) / Math.max(1e-9, lengths[i] - lengths[i - 1]);
    return { position: lerp3(path[i - 1], path[i], Math.min(1, t)), target: lerp3(look[i - 1], look[i], Math.min(1, t)) };
  };
}

export const filmLength = (film: Pick<Film, 'shots'>): number => film.shots.reduce((s, x) => s + x.duration, 0);

/** Which shot runs at `time`, and how far it is (0..1). */
export function shotAt(film: Pick<Film, 'shots'>, time: number): { index: number; u: number; start: number } {
  let start = 0;
  for (let index = 0; index < film.shots.length; index++) {
    const { duration } = film.shots[index];
    if (time < start + duration || index === film.shots.length - 1) return { index, u: Math.min(1, Math.max(0, (time - start) / duration)), start };
    start += duration;
  }
  return { index: 0, u: 0, start: 0 };
}

/** A value that runs from one end to the other during a shot. */
export const between = ([from, to]: [number, number], u: number): number => from + (to - from) * u;

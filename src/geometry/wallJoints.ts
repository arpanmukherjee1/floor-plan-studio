import type { Id, Vec2, Wall } from '../types/model';
import { cross, dot, len, normalize, perp, scale, sub } from './vec';
import { endpointKey } from './walls';

/**
 * Resolves how walls meet, so their solids neither overlap nor leave gaps.
 *
 * Works in each wall's own frame: `along` runs start -> end, `z` is +thickness/2 on the left face and
 * -thickness/2 on the right. At a corner each pair of neighbouring faces is cut where they cross (a mitre).
 * A wall ending against the middle of another stops at its face; the other wall stays whole.
 */

export type Side = 'left' | 'right';

/** A stretch of a long face between two junctions: normally one room looks at each span. */
export interface FaceSpan {
  /** Ends of the part you can see (between the walls that butt against this face). */
  a0: number;
  a1: number;
  /** Ends of the surface to draw. Differs from a0/a1 at T-junctions, where spans meet behind the other wall. */
  draw0: number;
  draw1: number;
  /** How far `along` moves per metre away from the face; mitres skirting and cornices. */
  slope0: number;
  slope1: number;
}

export interface WallJoints {
  left: FaceSpan[];
  right: FaceSpan[];
  /** Footprint in the wall frame, x = along, y = z. */
  outline: Vec2[];
  /** Vertical faces needed at the ends: free ends, thickness or height steps, blunted sharp corners. */
  ends: { from: Vec2; to: Vec2; side: Side }[];
}

/** A wall leaving a junction. A wall passing straight through a T counts as two arms. */
interface Arm {
  wall: Wall;
  length: number;
  half: number;
  origin: Vec2;
  dir: Vec2; // away from the junction
  forward: boolean; // dir is the wall's own direction
  at: number; // along-position of the junction on the wall
  through: boolean;
}

/** Where the faces of two neighbouring arms meet, as a distance out along each arm. */
interface Meet {
  a: number;
  b: number;
  slope: number;
  /** The two faces don't touch, so the gap needs a face of its own. */
  gap: boolean;
}

const SAME = 1e-3;
const MAX_MITRE = 3; // times half the thickness; sharper corners are blunted
const STRAIGHT = Math.sin((15 * Math.PI) / 180);

function meet(a: Arm, b: Arm): Meet {
  const sin = cross(a.dir, b.dir);
  const cos = dot(a.dir, b.dir);
  const straight = Math.abs(sin) < STRAIGHT && cos < 0;
  if (Math.abs(sin) < 1e-4 || (straight && Math.abs(a.half - b.half) > SAME))
    return { a: 0, b: 0, slope: 0, gap: cos < 0 && Math.abs(a.half - b.half) > SAME };
  const d = sub(facePoint(b, 0, -1), facePoint(a, 0, 1));
  const ta = cross(d, b.dir) / sin;
  const tb = cross(d, a.dir) / sin;
  const limit = MAX_MITRE * Math.max(a.half, b.half);
  const clamp = (t: number, arm: Arm) => Math.min(Math.max(t, -limit), arm.length * 0.98);
  const ca = clamp(ta, a);
  const cb = clamp(tb, b);
  return { a: ca, b: cb, slope: (1 + cos) / sin, gap: ca > ta + SAME || cb > tb + SAME };
}

/** Point `t` metres out on the counter-clockwise (1) or clockwise (-1) face of an arm, in plan space. */
function facePoint(arm: Arm, t: number, side: 1 | -1): Vec2 {
  const n = scale(perp(arm.dir), side * arm.half);
  return { x: arm.origin.x + arm.dir.x * t + n.x, y: arm.origin.y + arm.dir.y * t + n.y };
}

function inFrame(wall: Wall, p: Vec2): Vec2 {
  const d = normalize(sub(wall.end, wall.start));
  const q = sub(p, wall.start);
  return { x: dot(q, d), y: cross(d, q) };
}

interface Joint {
  arms: Arm[];
  meets: Meet[]; // meets[i] is between arms[i] and the next one counter-clockwise
}

function findJoints(walls: Wall[]): Joint[] {
  const nodes = new Map<string, { p: Vec2; ends: { wall: Wall; start: boolean }[] }>();
  for (const wall of walls)
    for (const start of [true, false]) {
      const p = start ? wall.start : wall.end;
      const k = endpointKey(p);
      if (!nodes.has(k)) nodes.set(k, { p, ends: [] });
      nodes.get(k)!.ends.push({ wall, start });
    }

  const joints: Joint[] = [];
  for (const [key, { p, ends }] of nodes) {
    const arms: Arm[] = ends.map(({ wall, start }) => {
      const length = len(sub(wall.end, wall.start));
      const dir = normalize(start ? sub(wall.end, wall.start) : sub(wall.start, wall.end));
      return { wall, length, half: wall.thickness / 2, origin: start ? wall.start : wall.end, dir, forward: start, at: start ? 0 : length, through: false };
    });
    for (const wall of walls) {
      if (endpointKey(wall.start) === key || endpointKey(wall.end) === key) continue;
      const span = sub(wall.end, wall.start);
      const length = len(span);
      const dir = normalize(span);
      const at = dot(sub(p, wall.start), dir);
      const half = wall.thickness / 2;
      // Any end that lands inside the wall's body joins it, not only exact centreline hits.
      if (at <= SAME || at >= length - SAME || Math.abs(cross(dir, sub(p, wall.start))) >= half) continue;
      const origin = { x: wall.start.x + dir.x * at, y: wall.start.y + dir.y * at };
      const shared = { wall, half, origin, at, through: true };
      arms.push({ ...shared, dir, length: length - at, forward: true });
      arms.push({ ...shared, dir: scale(dir, -1), length: at, forward: false });
    }
    arms.sort((a, b) => Math.atan2(a.dir.y, a.dir.x) - Math.atan2(b.dir.y, b.dir.x));
    joints.push({ arms, meets: arms.length > 1 ? arms.map((a, i) => meet(a, arms[(i + 1) % arms.length])) : [] });
  }
  return joints;
}

export function resolveWallJoints(walls: Wall[]): Map<Id, WallJoints> {
  const valid = walls.filter((w) => len(sub(w.end, w.start)) > SAME);
  const result = new Map<Id, WallJoints>();
  const span = (length: number): FaceSpan => ({ a0: 0, a1: length, draw0: 0, draw1: length, slope0: 0, slope1: 0 });
  /** Corner points of each wall end in outline order, filled in below. */
  const startCaps = new Map<Id, Vec2[]>();
  const endCaps = new Map<Id, Vec2[]>();
  for (const w of valid) {
    const length = len(sub(w.end, w.start));
    result.set(w.id, { left: [span(length)], right: [span(length)], outline: [], ends: [] });
  }

  for (const { arms, meets } of findJoints(valid)) {
    arms.forEach((arm, i) => {
      const out = result.get(arm.wall.id)!;
      const h = arm.half;
      const alongOf = (t: number) => (arm.forward ? arm.at + t : arm.at - t);
      const ccw: Side = arm.forward ? 'left' : 'right';
      const cw: Side = arm.forward ? 'right' : 'left';
      const zOf = (s: Side) => (s === 'left' ? h : -h);
      if (arms.length === 1) {
        const from = { x: arm.at, y: zOf(cw) };
        const to = { x: arm.at, y: zOf(ccw) };
        out.ends.push({ from, to, side: ccw });
        (arm.forward ? startCaps : endCaps).set(arm.wall.id, [from, to]);
        return;
      }
      const prevIndex = (i + arms.length - 1) % arms.length;
      const next = arms[(i + 1) % arms.length];
      const prev = arms[prevIndex];
      const mNext = meets[i];
      const mPrev = meets[prevIndex];

      const cut = (side: Side, t: number, slope: number, other: Arm) => {
        const along = alongOf(t);
        const signed = arm.forward ? slope : -slope;
        const spans = out[side];
        if (!arm.through) {
          if (arm.forward) Object.assign(spans[0], { a0: along, draw0: along, slope0: signed });
          else Object.assign(spans[spans.length - 1], { a1: along, draw1: along, slope1: signed });
          return;
        }
        if (other.wall === arm.wall) return; // nothing joins on this side
        // Split the span the junction falls in; the two arms of the wall each trim their half.
        let k = spans.findIndex((s) => arm.at > s.draw0 && arm.at < s.draw1);
        if (k >= 0) {
          const s = spans[k];
          spans.splice(k, 1, { ...s, a1: arm.at, draw1: arm.at, slope1: 0 }, { ...s, a0: arm.at, draw0: arm.at, slope0: 0 });
        }
        k = spans.findIndex((s) => (arm.forward ? s.draw0 : s.draw1) === arm.at);
        if (k < 0) return;
        if (arm.forward) Object.assign(spans[k], { a0: along, slope0: signed });
        else Object.assign(spans[k], { a1: along, slope1: signed });
      };
      cut(ccw, mNext.a, mNext.slope, next);
      cut(cw, mPrev.b, mPrev.slope, prev);
      if (arm.through) return;

      const cwPoint = { x: alongOf(mPrev.b), y: zOf(cw) };
      const ccwPoint = { x: alongOf(mNext.a), y: zOf(ccw) };
      const cap: Vec2[] = [cwPoint];
      // Of two faces that don't touch, the thicker wall (or the first, when equal) closes the gap.
      if (mPrev.gap && !prev.through && prev.half < h - 1e-9) {
        const to = inFrame(arm.wall, facePoint(prev, mPrev.a, 1));
        cap.push(to);
        out.ends.push({ from: cwPoint, to, side: cw });
      }
      // Between two halves of the same through wall the end is flat against it; elsewhere the walls share the centre.
      if (!(next.through && prev.through && next.wall === prev.wall)) cap.push({ x: arm.at, y: 0 });
      if (mNext.gap && !next.through && next.half <= h + 1e-9) {
        const from = inFrame(arm.wall, facePoint(next, mNext.b, -1));
        cap.push(from);
        out.ends.push({ from, to: ccwPoint, side: ccw });
      }
      cap.push(ccwPoint);
      // Rising above a lower neighbour: close the whole end (the lower part stays hidden inside the joint).
      if (arms.some((o) => o.wall.height < arm.wall.height - SAME)) out.ends.push({ from: cwPoint, to: ccwPoint, side: ccw });
      (arm.forward ? startCaps : endCaps).set(arm.wall.id, cap);
    });
  }

  // Start cap runs right -> left and end cap left -> right, which closes the loop.
  for (const w of valid) result.get(w.id)!.outline = [...(startCaps.get(w.id) ?? []), ...(endCaps.get(w.id) ?? [])];
  return result;
}

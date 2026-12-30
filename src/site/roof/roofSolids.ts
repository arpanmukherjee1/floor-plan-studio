import type { Vec2, Vec3 } from '../../types/model';
import { dist, normalize, sub } from '../../geometry/vec';
import { borderPieces } from '../geometry/paving';
import { offsetPolygon } from '../geometry/polygon';
import { FASCIA_HEIGHT, type PitchedRoof, type Segment3 } from '../geometry/roof';
import type { Random } from '../geometry/random';
import type { SolidBuilder } from '../mesh/solid';

/** Turns the abstract roof into tiles, boards, gutters and caps. One function per material. */

const TILE = 0.045; // m, thickness of the tile layer seen at the edges
const raise = (p: Vec3, y: number): Vec3 => ({ ...p, y: p.y + y });
const plan = (p: Vec3): Vec2 => ({ x: p.x, y: p.z });
export const facadeUv = (points: Vec3[]) => {
  const alongX = Math.abs(points[0].x - points[1].x) > Math.abs(points[0].z - points[1].z);
  return (p: Vec3): [number, number] => [alongX ? p.x : p.z, p.y];
};

/** Unit vector pointing away from the building across an outline edge. */
function outward([a, b]: Segment3): Vec2 {
  const d = normalize(sub(plan(b), plan(a)));
  return { x: d.y, y: -d.x };
}
const push = (p: Vec3, o: Vec2, by: number, y = 0): Vec3 => ({ x: p.x + o.x * by, y: p.y + y, z: p.z + o.y * by });

/** `sheets`: metal or glass roofing with a folded ridge instead of cap tiles. */
export function buildTiles(b: SolidBuilder, roof: PitchedRoof, sheets = false): void {
  for (const s of roof.slopes) {
    const d = normalize(sub(s.eave[1], s.eave[0]));
    // u runs along the eave and v up the slope, so tile courses stay level
    const uv = (p: Vec3): [number, number] => [
      -(p.x - s.eave[0].x) * d.x - (p.z - s.eave[0].y) * d.y,
      (-(p.x - s.eave[0].x) * d.y + (p.z - s.eave[0].y) * d.x) / Math.cos(s.pitch),
    ];
    b.face(s.points.map((p) => raise(p, TILE)), uv);
  }
  for (const seg of [...roof.eaves, ...roof.verges]) {
    const [p, q] = seg;
    const l = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    b.quad(q, p, raise(p, TILE), raise(q, TILE), [[l, 0], [0, 0], [0, TILE], [l, TILE]]);
  }
  roof.ridges.forEach((seg) => (sheets ? foldedRidge(b, seg) : ridgeCaps(b, seg)));
}

function foldedRidge(b: SolidBuilder, [p, q]: Segment3): void {
  const d = normalize(sub(plan(q), plan(p)));
  const l = Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
  for (const k of [-1, 1]) {
    const o = { x: -d.y * k, y: d.x * k };
    const [a, c] = k > 0 ? [p, q] : [q, p];
    const drop = TILE + 0.02;
    b.quad(push(a, o, 0.2, drop - 0.03), push(c, o, 0.2, drop - 0.03), raise(c, drop), raise(a, drop), [[0, 0], [l, 0], [l, 0.2], [0, 0.2]]);
    b.quad(raise(a, drop), raise(c, drop), push(c, o, 0.2, drop - 0.03), push(a, o, 0.2, drop - 0.03), [[0, 0.2], [l, 0.2], [l, 0], [0, 0]]);
  }
}

/** Half-round cap tiles, each a little proud of the next. */
function ridgeCaps(b: SolidBuilder, [from, to]: Segment3): void {
  const [lo, hi] = from.y <= to.y ? [from, to] : [to, from];
  const l = Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z);
  const n = Math.max(1, Math.round(l / 0.36));
  const d = normalize(sub(plan(hi), plan(lo)));
  const s = { x: -d.y, y: d.x };
  const ring = (t: number, r: number): Vec3[] =>
    [-1, -0.6, 0, 0.6, 1].map((k) => ({
      x: lo.x + (hi.x - lo.x) * t + s.x * k * r,
      y: lo.y + (hi.y - lo.y) * t + TILE - 0.035 + Math.sqrt(1 - Math.min(1, k * k)) * r * 0.62 + 0.012,
      z: lo.z + (hi.z - lo.z) * t + s.y * k * r,
    }));
  for (let i = 0; i < n; i++) {
    const a = ring(i / n, 0.135);
    const c = ring((i + 1) / n + 0.02 / l, 0.112);
    for (let k = 0; k < 4; k++)
      b.quad(a[k], a[k + 1], c[k + 1], c[k], [[k * 0.06, 0.5], [k * 0.06 + 0.06, 0.5], [k * 0.06 + 0.06, 0.5 + l / n], [k * 0.06, 0.5 + l / n]]);
    b.face([a[0], a[4], a[3], a[2], a[1]], (p) => [p.x + p.z, p.y]);
  }
}

/** Fascia, barge boards and the undersides of the overhang. */
export function buildTrim(b: SolidBuilder, roof: PitchedRoof, wallTop: number, open?: number): void {
  // a hair above the ceiling plane, which sits exactly on the wall top
  if (open === undefined) for (const s of roof.soffits) b.flat(s, wallTop + 0.006, {}, [], true);
  // seen from inside there is no soffit over the room, only a strip outside the walls
  else if (open > 0.02) for (const [p, q] of roof.eaves) {
    const o = outward([p, q]);
    b.flat([p, q, push(q, o, -open), push(p, o, -open)].map(plan), wallTop + 0.006, {}, [], true);
  }
  for (const e of roof.eaveEnds) b.face(e, facadeUv(e));
  if (open === undefined) buildUnderside(b, roof);
  for (const seg of roof.eaves) board(b, seg, FASCIA_HEIGHT);
  for (const seg of roof.verges) board(b, seg, 0.17);
}

/** The slopes from below. */
export function buildUnderside(b: SolidBuilder, roof: PitchedRoof): void {
  for (const s of roof.slopes) {
    const d = normalize(sub(s.eave[1], s.eave[0]));
    b.face([...s.points].reverse().map((p) => raise(p, -0.012)), (p) => [p.x * d.x + p.z * d.y, (p.z * d.x - p.x * d.y) / Math.cos(s.pitch)]);
  }
}

/** Gable walls from inside, `depth` behind the facade. */
export function buildGableLining(b: SolidBuilder, roof: PitchedRoof, depth: number): void {
  for (const g of roof.gables) {
    const o = outward([g[1], g[0]]);
    b.face([...g].reverse().map((p) => push(p, o, -depth)), facadeUv(g));
  }
}

function board(b: SolidBuilder, seg: Segment3, height: number): void {
  const [p, q] = seg;
  const o = outward(seg);
  const l = dist(plan(p), plan(q));
  const uv: [number, number][] = [[0, 0], [l, 0], [l, height], [0, height]];
  const [p0, q0] = [push(p, o, -0.022, -height), push(q, o, -0.022, -height)];
  const [p1, q1] = [raise(p, -height), raise(q, -height)];
  b.quad(q1, p1, p, q, uv);
  b.quad(p0, q0, raise(q0, height), raise(p0, height), uv);
  b.quad(p0, p1, q1, q0, uv);
}

const GUTTER = 0.055; // m radius

/** Half-round gutters along the eaves and a downpipe at both ends of the longest one. */
export function buildGutters(b: SolidBuilder, roof: PitchedRoof): void {
  for (const seg of roof.eaves) {
    const o = outward(seg);
    const [p, q] = seg;
    const l = dist(plan(p), plan(q));
    if (l < 0.3) continue;
    const profile = Array.from({ length: 8 }, (_, i) => {
      const a = Math.PI * (i / 7);
      return { out: GUTTER * (1.06 - Math.cos(a)), y: -0.012 - Math.sin(a) * GUTTER };
    });
    const at = (e: Vec3, k: number, grow = 0) => push(e, o, profile[k].out + grow, profile[k].y - (k > 0 && k < 7 ? grow : 0));
    for (let k = 0; k < 7; k++) {
      const uv: [number, number][] = [[0, k * 0.02], [l, k * 0.02], [l, k * 0.02 + 0.02], [0, k * 0.02 + 0.02]];
      b.quad(at(p, k), at(q, k), at(q, k + 1), at(p, k + 1), uv);
      b.quad(at(q, k, 0.003), at(p, k, 0.003), at(p, k + 1, 0.003), at(q, k + 1, 0.003), uv);
    }
    for (const [end, flip] of [[p, false], [q, true]] as const) {
      const cap = profile.map((_, k) => at(end, k));
      b.face(flip ? cap.reverse() : cap, (v) => [v.x + v.z, v.y]);
    }
  }
}

/** Downpipes standing against the wall near the outline's corners. */
export function buildDownpipes(b: SolidBuilder, outline: Vec2[], ground: number, top: number): void {
  let longest = 0;
  outline.forEach((a, i) => {
    if (dist(a, outline[(i + 1) % outline.length]) > dist(outline[longest], outline[(longest + 1) % outline.length]) + 0.01) longest = i;
  });
  const a = outline[longest];
  const c = outline[(longest + 1) % outline.length];
  const d = normalize(sub(c, a));
  for (const [end, k] of [[a, 1], [c, -1]] as const) {
    const at = { x: end.x + d.x * 0.18 * k + d.y * 0.06, y: end.y + d.y * 0.18 * k - d.x * 0.06 };
    const tube = Array.from({ length: 12 }, (_, i) => ({ x: at.x + Math.cos((i * Math.PI) / 6) * 0.036, y: at.y + Math.sin((i * Math.PI) / 6) * 0.036 }));
    b.band(tube, ground, tube, top);
    for (const y of [ground + 0.4, ground + (top - ground) * 0.75]) {
      const clip = offsetPolygon(tube, 0.006);
      b.prism(clip, y, y + 0.03, 0.003);
    }
  }
}

const PARAPET = { height: 0.34, width: 0.24 };

const SOFFIT = 0.03; // m, boards under the overhang and the line they show on the fascia

/** Timber boards under the overhang of a flat roof, running along each side. */
export function buildSoffit(board: () => SolidBuilder, r: Random, outline: Vec2[], overhang: number, wallTop: number): void {
  const rows = Math.max(1, Math.round((overhang + 0.05) / 0.12));
  const pitch = (overhang + 0.05) / rows;
  for (let i = 0; i < rows; i++)
    for (const p of borderPieces(outline, -0.05 + i * pitch, -0.05 + (i + 1) * pitch - 0.005, 4)) {
      const b = board();
      const frame = { angle: Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x), u: r() * 5, v: r() * 5 };
      b.prism(p, wallTop + 0.006, wallTop + SOFFIT, 0, frame);
      b.flat(p, wallTop + 0.006, frame, [], true);
    }
}

/** Flat roof in three materials: parapet (facade), coping (metal) and gravel. */
export function buildFlat(b: SolidBuilder, outline: Vec2[], overhang: number, wallTop: number, part: 'parapet' | 'coping' | 'gravel'): void {
  const outer = offsetPolygon(outline, overhang);
  const inner = offsetPolygon(outer, -PARAPET.width);
  const top = wallTop + PARAPET.height;
  if (part === 'gravel') b.flat(inner, wallTop + 0.14);
  if (part === 'parapet') {
    b.band(outer, wallTop + SOFFIT, outer, top);
    const inward = [...inner].reverse();
    b.band(inward, wallTop + 0.1, inward, top);
  }
  if (part === 'coping')
    for (const p of borderPieces(outer, -PARAPET.width - 0.02, 0.025, 2.4, 0.003)) {
      b.prism(p, top - 0.09, top + 0.012, 0.003);
      b.flat(p, top - 0.09, {}, [], true);
    }
}

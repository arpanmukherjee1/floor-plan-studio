import { edgeKey, type Cage } from '../../geometry/subdivide';
import { VertexPool, cleanLoop } from './surface';

/** Ready-made cages meant to be subdivided: cushions, tubes along a path, leaves. Metres. */

type P3 = [number, number, number];
export type SharpCage = Cage & { creases?: Set<string> };

/** Small repeatable irregularity, so soft things don't look machined. */
const wobble = (i: number, seed: number) => Math.sin(i * 12.9898 + seed * 78.233) * 0.5;

export interface CushionOptions {
  w: number;
  h: number; // at the middle
  d: number;
  /** How much of the height is bulge rather than side wall, 0..1. 1 = knife-edge throw pillow. */
  crown: number;
  /** Pull the sides in between the corners (throw pillows), 0..0.2. */
  waist?: number;
  seed?: number;
}

/** Upholstered cushion lying flat, its thickness along Y. */
export function cushionCage({ w, h, d, crown, waist = 0, seed = 1 }: CushionOptions): Cage {
  const t = [-1, -0.9, -0.55, 0, 0.55, 0.9, 1];
  const n = t.length;
  const edge = (h * (1 - crown)) / 2, rise = (h * crown) / 2;
  const pool = new VertexPool();
  const faces: number[][] = [];
  const at = (i: number, j: number, y: number): P3 => {
    const u = t[i], v = t[j];
    const pull = (o: number) => 1 - waist * (1 - o * o);
    return [(u * w * pull(v)) / 2, y, (v * d * pull(u)) / 2];
  };
  const sheet = (sign: 1 | -1) =>
    t.map((u, i) =>
      t.map((v, j) => {
        const puff = (1 - Math.abs(u) ** 2.6) * (1 - Math.abs(v) ** 2.6);
        const y = sign * (edge + rise * Math.sqrt(puff)) * (1 + 0.05 * wobble(i * 7 + j, seed + sign));
        return pool.add(...at(i, j, y));
      }),
    );
  const top = sheet(1), bottom = sheet(-1);
  for (let i = 0; i + 1 < n; i++)
    for (let j = 0; j + 1 < n; j++) {
      faces.push([top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]]);
      faces.push([bottom[i][j], bottom[i + 1][j], bottom[i + 1][j + 1], bottom[i][j + 1]]);
    }
  // side walls: walk the rim once, counter-clockwise seen from above
  const rim: [number, number][] = [];
  for (let i = 0; i < n - 1; i++) rim.push([i, n - 1]);
  for (let j = n - 1; j > 0; j--) rim.push([n - 1, j]);
  for (let i = n - 1; i > 0; i--) rim.push([i, 0]);
  for (let j = 0; j < n - 1; j++) rim.push([0, j]);
  rim.forEach(([i, j], k) => {
    const [i2, j2] = rim[(k + 1) % rim.length];
    const clean = cleanLoop([bottom[i][j], bottom[i2][j2], top[i2][j2], top[i][j]]);
    if (clean) faces.push(clean.loop);
  });
  return { positions: pool.positions, faces };
}

/** Round bar along a path. `radius` may vary along it (t = 0..1). */
export function tubeCage(path: P3[], radius: number | ((t: number) => number), closed = false, sides = 8): SharpCage {
  const shrink = (2 + Math.cos((2 * Math.PI) / sides)) / 3; // what subdivision takes off a polygon
  const n = path.length;
  const dir = (i: number): P3 => {
    const a = closed ? path[(i + n - 1) % n] : path[Math.max(0, i - 1)];
    const b = closed ? path[(i + 1) % n] : path[Math.min(n - 1, i + 1)];
    return unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  };
  const first = dir(0);
  let side = unit(cross(first, Math.abs(first[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const positions: number[] = [];
  path.forEach((p, i) => {
    const f = dir(i);
    const k = side[0] * f[0] + side[1] * f[1] + side[2] * f[2];
    side = unit([side[0] - f[0] * k, side[1] - f[1] * k, side[2] - f[2] * k]);
    const up = cross(f, side);
    const r = (typeof radius === 'number' ? radius : radius(i / Math.max(1, n - 1))) / shrink;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 2 * Math.PI;
      positions.push(...([0, 1, 2].map((c) => p[c] + (side[c] * Math.cos(a) + up[c] * Math.sin(a)) * r) as P3));
    }
  });
  const faces: number[][] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++)
    for (let s = 0; s < sides; s++) {
      const a = i * sides, b = ((i + 1) % n) * sides, s2 = (s + 1) % sides;
      faces.push([a + s, a + s2, b + s2, b + s]);
    }
  if (!closed) {
    faces.push(Array.from({ length: sides }, (_, s) => sides - 1 - s));
    faces.push(Array.from({ length: sides }, (_, s) => (n - 1) * sides + s));
  }
  if (closed) return { positions, faces };
  // sharp end rings: sawn off, not melted
  const ring = (start: number) => Array.from({ length: sides }, (_, s) => edgeKey(start + s, start + ((s + 1) % sides)));
  return { positions, faces, creases: new Set([...ring(0), ...ring((n - 1) * sides)]) };
}

/** Rectangle path with rounded corners in the XZ plane, for piping and metal frames. */
export function roundedRectPath(w: number, d: number, r: number, y = 0, perCorner = 3): P3[] {
  const out: P3[] = [];
  const corners: [number, number, number][] = [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]];
  for (const [sx, sz, start] of corners)
    for (let k = 0; k <= perCorner; k++) {
      const a = ((start + (90 * k) / perCorner) * Math.PI) / 180;
      out.push([sx * (w / 2 - r) + Math.cos(a) * r, y, sz * (d / 2 - r) + Math.sin(a) * r]);
    }
  return out;
}

export interface LeafOptions {
  base: P3;
  length: number;
  width: number;
  /** Compass direction the leaf leans to, and how far from vertical it starts and ends (radians). */
  heading: number;
  lean: number;
  curl: number;
  twist?: number;
  /** Where the leaf is widest, 0 = base, 1 = tip. */
  belly?: number;
}

/** Thin folded blade growing from `base`. Open sheet: draw both sides. */
export function leafCage(o: LeafOptions): Cage {
  const rows = 7;
  const positions: number[] = [];
  const faces: number[][] = [];
  const p: P3 = [...o.base];
  const out: P3 = [Math.sin(o.heading), 0, Math.cos(o.heading)];
  const belly = o.belly ?? 0.4;
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const a = o.lean + o.curl * t * t;
    const f: P3 = [out[0] * Math.sin(a), Math.cos(a), out[2] * Math.sin(a)];
    const turn = (o.twist ?? 0) * t;
    const flat: P3 = [out[2], 0, -out[0]];
    const nrm = cross(f, flat);
    const s = [0, 1, 2].map((c) => flat[c] * Math.cos(turn) + nrm[c] * Math.sin(turn)) as P3;
    const n2 = cross(f, s);
    const shape = t < belly ? 0.45 + 0.55 * Math.sin((t / belly) * (Math.PI / 2)) : Math.cos(((t - belly) / (1 - belly)) * (Math.PI / 2)) ** 0.8;
    const half = (o.width / 2) * Math.max(0.03, shape);
    for (const e of [-1, 0, 1]) positions.push(...([0, 1, 2].map((c) => p[c] + s[c] * e * half + n2[c] * (e ? half * 0.35 : 0)) as P3));
    for (let c = 0; c < 3; c++) p[c] += (f[c] * o.length) / (rows - 1);
    if (i) for (const e of [0, 1]) faces.push([(i - 1) * 3 + e, (i - 1) * 3 + e + 1, i * 3 + e + 1, i * 3 + e]);
  }
  return { positions, faces };
}

export function mergeCages(cages: SharpCage[]): SharpCage {
  const out = { positions: [] as number[], faces: [] as number[][], creases: new Set<string>() };
  for (const c of cages) {
    const base = out.positions.length / 3;
    out.positions.push(...c.positions);
    out.faces.push(...c.faces.map((f) => f.map((v) => v + base)));
    for (const k of c.creases ?? []) {
      const [a, b] = k.split('_').map(Number);
      out.creases.add(edgeKey(a + base, b + base));
    }
  }
  return out;
}

const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function unit(v: P3): P3 {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

import { DepthFusion, type DepthFrame } from './depthFusion';

/**
 * Finds the phone inside a room it scanned earlier. Every AR session starts with its own origin, so a walk that
 * goes on after a break first has to learn how the new axes lie on the old ones. Gravity gives "up", which
 * leaves a turn and a shift: try them all roughly, then settle the best few on the saved surface.
 */

interface Placing {
  yaw: number;
  x: number;
  y: number;
  z: number;
}
interface Fit extends Placing {
  /** Share of the points that lie on the saved surface. */
  match: number;
}

const FIRST_TRY = 4000; // points seen before the first attempt
const NEXT_TRY = 2500;
const CELL = 0.15; // m
const ON_SURFACE = 0.05; // m
const MIN_MATCH = 0.65;
// The best different placing has to fail clearly, or a room that looks alike from both ends would be guessed at.
const MIN_LEAD = 0.15;
const RIVAL_MATCH = 0.78;

export class Relocator {
  /** What the phone sees now, in its new axes. */
  private readonly now = new DepthFusion('walkthrough');
  private readonly map: NearMap;
  private nextTry = FIRST_TRY;

  constructor(private readonly saved: DepthFusion) {
    this.map = new NearMap(saved.points, saved.pointCount);
  }

  /** Distance at the centre of the view, m. */
  distance = 0;

  /** Feed one depth image. Returns the matrix from the new axes to the saved ones once the place is recognised. */
  add(frame: DepthFrame): Float32Array | null {
    this.distance = this.now.addFrame(frame);
    if (this.now.pointCount < this.nextTry) return null;
    this.nextTry = this.now.pointCount + NEXT_TRY;
    const placing = this.locate([frame.pose[12], frame.pose[14]]);
    if (!placing) return null;
    const c = Math.cos(placing.yaw);
    const s = Math.sin(placing.yaw);
    return Float32Array.from([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, placing.x, placing.y, placing.z, 1]);
  }

  private locate(phone: [number, number]): Placing | null {
    const points = samplePoints(this.now.points, this.now.pointCount);
    const heights = heightShifts(this.saved, this.now);
    const fits: Fit[] = [];
    for (const rough of this.search(points, heights, phone)) {
      const fit = settle(this.saved, points, this.nudge(points, rough));
      if (!fits.some((f) => alike(f, fit, phone))) fits.push(fit);
    }
    fits.sort((a, b) => b.match - a.match);
    const [best, next] = fits;
    const rival = next?.match ?? 0;
    return best && best.match >= MIN_MATCH && rival < RIVAL_MATCH && best.match - rival >= MIN_LEAD ? best : null;
  }

  /** The most promising placings on a coarse raster that put the phone inside the saved area. */
  private search(points: Float32Array, heights: number[], phone: [number, number]): Placing[] {
    const { min, max } = this.map;
    const step = Math.max(0.3, Math.sqrt(((max[0] - min[0]) * (max[2] - min[2])) / 1500));
    const found: (Placing & { score: number })[] = [];
    const few = points.filter((_, i) => Math.floor(i / 3) % 3 === 0);
    const turned = new Float32Array(few.length);
    for (let deg = 0; deg < 360; deg += 8) {
      const yaw = (deg * Math.PI) / 180;
      const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
      turn(few, c, s, turned);
      const px = c * phone[0] + s * phone[1];
      const pz = c * phone[1] - s * phone[0];
      for (const y of heights)
        for (let wx = min[0]; wx <= max[0]; wx += step)
          for (let wz = min[2]; wz <= max[2]; wz += step) {
            const [x, z] = [wx - px, wz - pz];
            found.push({ yaw, x, y, z, score: this.map.score(turned, x, y, z) });
          }
    }
    found.sort((a, b) => b.score - a.score);
    const picked: Placing[] = [];
    for (const f of found) {
      if (picked.length >= 24) break;
      if (!picked.some((p) => alike(p, f, phone, 0.35, 0.2))) picked.push(f);
    }
    return picked;
  }

  /** Closer raster around one placing, to get within reach of the surface. */
  private nudge(points: Float32Array, start: Placing): Placing {
    const turned = new Float32Array(points.length);
    let best = start;
    let top = -1;
    for (let k = -2; k <= 2; k++) {
      const yaw = start.yaw + (k * 2.5 * Math.PI) / 180;
      turn(points, Math.cos(yaw), Math.sin(yaw), turned);
      for (let i = -3; i <= 3; i++)
        for (let j = -3; j <= 3; j++) {
          const [x, z] = [start.x + i * 0.08, start.z + j * 0.08];
          const score = this.map.score(turned, x, start.y, z);
          if (score > top) [top, best] = [score, { yaw, x, y: start.y, z }];
        }
    }
    return best;
  }
}

function alike(a: Placing, b: Placing, [px, pz]: [number, number], metres = 0.5, radians = 0.35): boolean {
  const at = ({ yaw, x, z }: Placing) => [Math.cos(yaw) * px + Math.sin(yaw) * pz + x, Math.cos(yaw) * pz - Math.sin(yaw) * px + z];
  const [p, q] = [at(a), at(b)];
  const angle = Math.abs(Math.atan2(Math.sin(a.yaw - b.yaw), Math.cos(a.yaw - b.yaw)));
  return angle < radians && Math.hypot(p[0] - q[0], p[1] - q[1]) < metres && Math.abs(a.y - b.y) < 0.3;
}

function turn(points: Float32Array, c: number, s: number, out: Float32Array): void {
  for (let i = 0; i < points.length; i += 3) {
    out[i] = c * points[i] + s * points[i + 2];
    out[i + 1] = points[i + 1];
    out[i + 2] = c * points[i + 2] - s * points[i];
  }
}

/** Up to 400 spread-out points, few of them on floor and ceiling, which fit wherever you stand. */
function samplePoints(points: Float32Array, count: number): Float32Array {
  const cells = new Map<string, number>();
  const levels = new Map<number, number>();
  for (let i = 0; i < count * 3; i += 3) {
    const key = `${Math.floor(points[i] / 0.1)},${Math.floor(points[i + 1] / 0.1)},${Math.floor(points[i + 2] / 0.1)}`;
    if (cells.has(key)) continue;
    cells.set(key, i);
    const level = Math.floor(points[i + 1] / 0.1);
    levels.set(level, (levels.get(level) ?? 0) + 1);
  }
  const usual = [...levels.values()].sort((a, b) => a - b)[levels.size >> 1];
  const flat: number[] = [];
  const upright: number[] = [];
  for (const i of cells.values()) (levels.get(Math.floor(points[i + 1] / 0.1))! > usual * 2.5 ? flat : upright).push(i);
  const some = (list: number[], n: number) => (list.length <= n ? list : Array.from({ length: n }, (_, k) => list[Math.floor((k * list.length) / n)]));
  const chosen = [...some(upright, 330), ...some(flat, 70)];
  const out = new Float32Array(chosen.length * 3);
  chosen.forEach((i, k) => out.set(points.subarray(i, i + 3), k * 3));
  return out;
}

/** How much higher the old origin may sit: floors, tables and ceilings give both scans the same peaks by height. */
function heightShifts(saved: DepthFusion, now: DepthFusion): number[] {
  const BIN = 0.05;
  const BINS = 160; // 8 m around the origin
  const profile = ({ points, pointCount }: DepthFusion) => {
    const h = new Float32Array(BINS);
    for (let i = 1; i < pointCount * 3; i += 3) {
      const b = Math.floor(points[i] / BIN) + BINS / 2;
      if (b >= 0 && b < BINS) h[b]++;
    }
    return h.map(Math.sqrt);
  };
  const [a, b] = [profile(saved), profile(now)];
  const shifts: { d: number; score: number }[] = [];
  for (let d = -26; d <= 26; d++) {
    let score = 0;
    for (let i = Math.max(0, -d); i < BINS && i + d < BINS; i++) score += a[i + d] * b[i];
    shifts.push({ d, score });
  }
  shifts.sort((p, q) => q.score - p.score);
  const picked: number[] = [];
  for (const { d } of shifts) if (picked.length < 3 && picked.every((p) => Math.abs(p - d) > 2)) picked.push(d);
  return picked.map((d) => d * BIN);
}

/** Turn and shift step by step (Gauss-Newton) until the points lie on the saved surface. */
function settle(saved: DepthFusion, points: Float32Array, start: Placing): Fit {
  const h = saved.settings.voxel;
  let { yaw, x, y, z } = start;
  let match = 0;
  for (let round = 0; round < 25; round++) {
    const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
    const A = new Float64Array(16);
    const b = new Float64Array(4);
    let on = 0;
    for (let i = 0; i < points.length; i += 3) {
      const rx = c * points[i] + s * points[i + 2];
      const rz = c * points[i + 2] - s * points[i];
      const [wx, wy, wz] = [rx + x, points[i + 1] + y, rz + z];
      const d = saved.distanceAt(wx, wy, wz);
      if (d === null) continue;
      if (Math.abs(d) < ON_SURFACE) on++;
      const slope = (dx: number, dy: number, dz: number) => {
        const up = saved.distanceAt(wx + dx, wy + dy, wz + dz);
        const down = saved.distanceAt(wx - dx, wy - dy, wz - dz);
        return up === null || down === null ? 0 : (up - down) / (2 * h);
      };
      const [gx, gy, gz] = [slope(h, 0, 0), slope(0, h, 0), slope(0, 0, h)];
      const J = [gx * rz - gz * rx, gx, gy, gz];
      const w = 1 / (1 + (d / 0.06) ** 2); // things that moved since must not pull
      for (let p = 0; p < 4; p++) {
        b[p] -= w * J[p] * d;
        for (let q = 0; q < 4; q++) A[p * 4 + q] += w * J[p] * J[q];
      }
    }
    match = on / (points.length / 3);
    const step = solve4(A, b);
    if (!step) break;
    yaw += step[0];
    x += step[1];
    y += step[2];
    z += step[3];
    if (Math.abs(step[0]) < 1e-4 && Math.hypot(step[1], step[2], step[3]) < 1e-3) break;
  }
  return { yaw, x, y, z, match };
}

function solve4(A: Float64Array, b: Float64Array): number[] | null {
  for (let i = 0; i < 4; i++) A[i * 5] += 0.5; // hold still where the points say nothing
  for (let i = 0; i < 4; i++) {
    if (!(A[i * 5] > 1e-9)) return null;
    for (let r = i + 1; r < 4; r++) {
      const f = A[r * 4 + i] / A[i * 5];
      for (let c = i; c < 4; c++) A[r * 4 + c] -= f * A[i * 4 + c];
      b[r] -= f * b[i];
    }
  }
  const out = [0, 0, 0, 0];
  for (let i = 3; i >= 0; i--) {
    let v = b[i];
    for (let c = i + 1; c < 4; c++) v -= A[i * 4 + c] * out[c];
    out[i] = v / A[i * 5];
  }
  return out;
}

/** Raster of the saved points: 3 where there is one, 2 and 1 in the cells around it. */
class NearMap {
  readonly min = [Infinity, Infinity, Infinity];
  readonly max = [-Infinity, -Infinity, -Infinity];
  private readonly size: number[];
  private readonly origin: number[];
  private readonly cells: Uint8Array;

  constructor(points: Float32Array, count: number) {
    for (let i = 0; i < count * 3; i++) {
      this.min[i % 3] = Math.min(this.min[i % 3], points[i]);
      this.max[i % 3] = Math.max(this.max[i % 3], points[i]);
    }
    if (!count) [this.min, this.max].forEach((m) => m.fill(0));
    this.origin = this.min.map((v) => v - 3 * CELL);
    this.size = this.max.map((v, k) => Math.ceil((v - this.origin[k]) / CELL) + 3);
    const [nx, ny, nz] = this.size;
    this.cells = new Uint8Array(nx * ny * nz);
    for (let i = 0; i < count * 3; i += 3) this.cells[this.index(points[i], points[i + 1], points[i + 2])] = 3;
    for (const value of [2, 1]) this.spread(value);
  }

  private index(x: number, y: number, z: number): number {
    const [nx, ny, nz] = this.size;
    const i = Math.floor((x - this.origin[0]) / CELL);
    const j = Math.floor((y - this.origin[1]) / CELL);
    const k = Math.floor((z - this.origin[2]) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : (i * ny + j) * nz + k;
  }

  private spread(value: number): void {
    const [, ny, nz] = this.size;
    const { cells } = this;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] !== value + 1) continue;
      for (const d of [1, nz, ny * nz]) for (const n of [i - d, i + d]) if (n >= 0 && n < cells.length && cells[n] < value) cells[n] = value;
    }
  }

  score(points: Float32Array, x: number, y: number, z: number): number {
    let sum = 0;
    for (let i = 0; i < points.length; i += 3) {
      const at = this.index(points[i] + x, points[i + 1] + y, points[i + 2] + z);
      if (at >= 0) sum += this.cells[at];
    }
    return sum;
  }
}

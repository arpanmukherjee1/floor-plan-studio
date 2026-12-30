import type { CaptureMode, Point3 } from '../types';
import { BlockGrid, grown } from './blockGrid';
import type { Mat4 } from './matrix';

/**
 * Turns a stream of depth images into one surface. Every reading writes a signed distance into a sparse
 * grid (TSDF), so repeated looks average out; surfaceNets.ts reads the surface back out of it.
 * Ported from the owner's Room LiDAR page, where these constants were tuned on a real phone.
 */

export interface DepthFrame {
  /** Metres at normalised view coordinates, (0,0) top left. 0 = no reading. */
  depthAt: (u: number, v: number) => number;
  projection: Mat4;
  /** Camera to world. */
  pose: Mat4;
}

/** Readings taken per frame. */
export const GRID_W = 48;
export const GRID_H = 96;

const NEAR = 0.2;
const FAR = 5; // readings beyond this are too rough to keep
const FUSE_FAR = 4.2;
const HITS_TO_CONFIRM = 3;
const MAX_POINTS = 1_000_000;
const MAX_SIGHT_LINES = 40_000;

export interface FusionSettings {
  pointCell: number; // m, spacing of the live point cloud
  voxel: number; // m, surface grid
  front: number; // voxels of influence towards the camera
  back: number; // voxels behind the surface; thin, so both sides of a wall stay apart
}

export const FUSION_SETTINGS: Record<CaptureMode, FusionSettings> = {
  room: { pointCell: 0.02, voxel: 0.03, front: 7, back: 4 },
  walkthrough: { pointCell: 0.03, voxel: 0.045, front: 5, back: 3 },
};

/** Everything fused so far, as plain data for IndexedDB. */
export interface FusionState {
  surface: Int32Array;
  distanceSum: Float32Array<ArrayBuffer>;
  weight: Float32Array<ArrayBuffer>;
  points: Float32Array<ArrayBuffer>;
  pointGrid: Int32Array;
  pointHits: Uint8Array<ArrayBuffer>;
  coverage: Map<number, number>;
  seen: Record<'floor' | 'ceiling' | 'wall', Set<number>>;
  sightLines: Float32Array<ArrayBuffer>;
}

/** Key of a 10 cm floor-plan cell in `DepthFusion.coverage`. */
const MAP_STEP = 0.1;
const mapKey = (x: number, z: number) => (Math.floor(x / MAP_STEP) + 4096) * 8192 + Math.floor(z / MAP_STEP) + 4096;
export const mapCell = (key: number): [number, number] => [
  (Math.floor(key / 8192) - 4096) * MAP_STEP,
  ((key % 8192) - 4096) * MAP_STEP,
];

export class DepthFusion {
  readonly settings: FusionSettings;

  /** TSDF: weighted distance sum and weight per cell of `surface`. */
  readonly surface = new BlockGrid(24_000, (n) => {
    this.distanceSum = grown(this.distanceSum, n);
    this.weight = grown(this.weight, n);
  });
  distanceSum = new Float32Array(0);
  weight = new Float32Array(0);

  /** Confirmed points for the live view, xyz. */
  points = new Float32Array(0);
  pointCount = 0;
  /** Points seen from above per 10 cm cell, for the mini-map. */
  readonly coverage = new Map<number, number>();
  /** World point under the centre of the screen. */
  aim: Point3 | null = null;
  sightLines = new Float32Array(MAX_SIGHT_LINES * 6);
  sightLineCount = 0;
  /** 10 cm map cells where each kind of surface was seen; drives the guidance. */
  readonly seen = { floor: new Set<number>(), ceiling: new Set<number>(), wall: new Set<number>() };

  /** Last frame, row by row from the top: depth, world position, and whether the reading is trustworthy. */
  readonly depth = new Float32Array(GRID_W * GRID_H);
  readonly world = new Float32Array(GRID_W * GRID_H * 3);
  readonly solid = new Uint8Array(GRID_W * GRID_H);

  private readonly pointGrid = new BlockGrid(100_000, (n) => (this.pointHits = grown(this.pointHits, n)));
  private pointHits = new Uint8Array(0);

  constructor(
    mode: CaptureMode,
    private readonly random: () => number = Math.random,
  ) {
    this.settings = FUSION_SETTINGS[mode];
  }

  get full(): boolean {
    return this.pointCount >= MAX_POINTS || this.surface.full || this.pointGrid.full;
  }

  save(): FusionState {
    const { surface, pointGrid, coverage, seen } = this;
    return {
      surface: surface.save(),
      distanceSum: this.distanceSum.slice(0, surface.cellCount),
      weight: this.weight.slice(0, surface.cellCount),
      points: this.points.slice(0, this.pointCount * 3),
      pointGrid: pointGrid.save(),
      pointHits: this.pointHits.slice(0, pointGrid.cellCount),
      coverage,
      seen,
      sightLines: this.sightLines.slice(0, this.sightLineCount * 6),
    };
  }

  /** Continue from a saved state. Only on a new instance of the same mode. */
  restore(s: FusionState): void {
    this.surface.restore(s.surface);
    this.pointGrid.restore(s.pointGrid);
    this.distanceSum = s.distanceSum;
    this.weight = s.weight;
    this.pointHits = s.pointHits;
    this.points = s.points;
    this.pointCount = s.points.length / 3;
    s.coverage.forEach((n, key) => this.coverage.set(key, n));
    for (const side of ['floor', 'ceiling', 'wall'] as const) s.seen[side].forEach((key) => this.seen[side].add(key));
    this.sightLines.set(s.sightLines);
    this.sightLineCount = s.sightLines.length / 6;
  }

  /** Signed distance from the fused surface near a point, or null where nothing was fused. */
  distanceAt(x: number, y: number, z: number): number | null {
    const { voxel } = this.settings;
    const j = this.surface.cell(Math.round(x / voxel), Math.round(y / voxel), Math.round(z / voxel));
    return j >= 0 && this.weight[j] > 0 ? this.distanceSum[j] / this.weight[j] : null;
  }

  /** Fuse one depth image. Returns the distance at the centre of the view. */
  addFrame(frame: DepthFrame): number {
    this.readFrame(frame);
    for (let y = 0; y < GRID_H - 1; y++)
      for (let x = 0; x < GRID_W - 1; x++) {
        const i = y * GRID_W + x;
        if (!this.solid[i]) continue;
        const z = this.depth[i];
        if (z < FUSE_FAR) {
          this.fuseReading(x, y, z, frame.pose);
          if (x % 3 === 1 && y % 3 === 1) this.carve(i, z, frame.pose);
        }
        if (x % 8 === 4 && y % 12 === 6) this.addSightLine(i, frame.pose);
        this.addPoint(i);
      }
    return this.readAim(frame);
  }

  private readFrame({ depthAt, projection: P, pose: M }: DepthFrame): void {
    const { depth, world, solid } = this;
    const jx = this.random();
    const jy = this.random(); // shifts the sample grid each frame, so gaps fill in
    for (let y = 0; y < GRID_H; y++)
      for (let x = 0; x < GRID_W; x++) {
        const i = y * GRID_W + x;
        const u = (x + jx) / GRID_W;
        const v = (y + jy) / GRID_H;
        const z = (depth[i] = depthAt(u, v));
        const vx = ((2 * u - 1 + P[8]) * z) / P[0];
        const vy = ((1 - 2 * v + P[9]) * z) / P[5];
        for (let k = 0; k < 3; k++) world[i * 3 + k] = M[k] * vx + M[4 + k] * vy - M[8 + k] * z + M[12 + k];
      }
    for (let y = 0; y < GRID_H; y++)
      for (let x = 0; x < GRID_W; x++) {
        const i = y * GRID_W + x;
        const z = depth[i];
        const inside = x < GRID_W - 1 && y < GRID_H - 1 && z > NEAR && z < FAR;
        solid[i] = inside && Math.abs(depth[i + 1] - z) + Math.abs(depth[i + GRID_W] - z) < z * 0.15 ? 1 : 0;
      }
  }

  private fuseReading(x: number, y: number, z: number, M: Mat4): void {
    const { world: W, depth, settings, surface } = this;
    const { voxel, front, back } = settings;
    const i = y * GRID_W + x;
    const a = i * 3;
    // surface direction from neighbours two readings away that lie at a similar depth
    const near = (p: number) => (Math.abs(depth[p] - z) < z * 0.12 ? p : i);
    const x0 = (x > 1 ? near(i - 2) : i) * 3;
    const x1 = (x < GRID_W - 2 ? near(i + 2) : i) * 3;
    const y0 = (y > 1 ? near(i - 2 * GRID_W) : i) * 3;
    const y1 = (y < GRID_H - 2 ? near(i + 2 * GRID_W) : i) * 3;
    const ux = W[x1] - W[x0], uy = W[x1 + 1] - W[x0 + 1], uz = W[x1 + 2] - W[x0 + 2];
    const vx = W[y1] - W[y0], vy = W[y1 + 1] - W[y0 + 1], vz = W[y1 + 2] - W[y0 + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz);
    if (!(l > 0)) return;
    if (nx * (M[12] - W[a]) + ny * (M[13] - W[a + 1]) + nz * (M[14] - W[a + 2]) < 0) l = -l; // face the camera
    nx /= l; ny /= l; nz /= l;

    const w = 1 / Math.max(z * z, 0.3); // close readings count most
    const top = front * voxel;
    for (let k = -back; k <= front; k++) {
      const gx = Math.round(W[a] / voxel + nx * k);
      const gy = Math.round(W[a + 1] / voxel + ny * k);
      const gz = Math.round(W[a + 2] / voxel + nz * k);
      const j = surface.cell(gx, gy, gz, true);
      if (j < 0) continue;
      const h = (gx * voxel - W[a]) * nx + (gy * voxel - W[a + 1]) * ny + (gz * voxel - W[a + 2]) * nz;
      const q = k < 0 ? w * (1 + k / (back + 1)) : w;
      this.distanceSum[j] += q * Math.min(h, top);
      this.weight[j] += q;
    }

    const side = Math.abs(ny) < 0.4 ? 'wall' : ny > 0.85 && W[a + 1] < -0.7 ? 'floor' : ny < -0.85 && W[a + 1] > 0.4 ? 'ceiling' : null;
    if (side) this.seen[side].add(mapKey(W[a], W[a + 2]));
  }

  /** Whatever the camera looks straight through cannot be solid. */
  private carve(i: number, z: number, M: Mat4): void {
    const { world: W, surface, settings } = this;
    const { voxel, front } = settings;
    const a = i * 3;
    const w = 0.5 / Math.max(z * z, 0.3);
    for (let q = 0.3; q < z - 0.3; q += voxel * 1.6) {
      const f = q / z;
      const j = surface.cell(
        Math.round((M[12] + (W[a] - M[12]) * f) / voxel),
        Math.round((M[13] + (W[a + 1] - M[13]) * f) / voxel),
        Math.round((M[14] + (W[a + 2] - M[14]) * f) / voxel),
      );
      if (j >= 0 && this.distanceSum[j] < 0) {
        this.distanceSum[j] += w * front * voxel;
        this.weight[j] += w;
      }
    }
  }

  private addPoint(i: number): void {
    const X = this.world[i * 3], Y = this.world[i * 3 + 1], Z = this.world[i * 3 + 2];
    const s = this.settings.pointCell;
    const j = this.pointGrid.cell(Math.floor(X / s), Math.floor(Y / s), Math.floor(Z / s), true);
    if (j < 0 || this.pointHits[j] >= HITS_TO_CONFIRM) return;
    if (++this.pointHits[j] < HITS_TO_CONFIRM || this.pointCount >= MAX_POINTS) return;
    this.points = grown(this.points, (this.pointCount + 1) * 3);
    this.points.set([X, Y, Z], this.pointCount * 3);
    this.pointCount++;
    const key = mapKey(X, Z);
    this.coverage.set(key, (this.coverage.get(key) ?? 0) + 1);
  }

  private addSightLine(i: number, M: Mat4): void {
    // once full, overwrite at random so the whole walk stays represented
    const slot = this.sightLineCount < MAX_SIGHT_LINES ? this.sightLineCount++ : Math.floor(this.random() * MAX_SIGHT_LINES);
    this.sightLines.set([M[12], M[13], M[14], this.world[i * 3], this.world[i * 3 + 1], this.world[i * 3 + 2]], slot * 6);
  }

  private readAim({ depthAt, projection: P, pose: M }: DepthFrame): number {
    const z = depthAt(0.5, 0.5);
    const x = (P[8] * z) / P[0];
    const y = (P[9] * z) / P[5];
    const at = (k: number) => M[k] * x + M[4 + k] * y - M[8 + k] * z + M[12 + k];
    this.aim = z > 0 ? [at(0), at(1), at(2)] : null;
    return z;
  }
}

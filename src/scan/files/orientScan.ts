import { findPeaks } from '../capture/planes';
import { findLevels } from '../convert/levels';
import { sampleSurface, type SurfaceSamples } from '../convert/surfaceSamples';
import type { ScanMesh } from '../types';

/** Brings a scan from another app upright (+Y up), to metres, and with normals facing into the rooms. In place. */

export type UpAxis = 'y' | 'z' | 'x';

export interface OrientResult {
  up: UpAxis;
  /** Factor applied to reach metres. */
  scale: number;
  notes: string[];
}

export function orientScan(mesh: ScanMesh, options: { up?: UpAxis; yUpIsStandard: boolean }): OrientResult {
  const notes: string[] = [];
  const size = longestSide(mesh.positions);
  let scale = size > 1000 ? 0.001 : size > 60 ? 0.01 : 1;
  if (scale !== 1) scalePositions(mesh, scale);

  const samples = sampleSurface(mesh, 0.05);
  const [up, sign] = options.up ? [options.up, uprightSign(samples, options.up)] : guessUp(samples, options.yUpIsStandard);
  turnUpright(mesh, up, sign);
  if (up !== 'y') notes.push(`The file used ${up.toUpperCase()} as up. It was turned upright.`);

  const level = findLevels(sampleSurface(mesh, 0.05));
  const height = level.ceilingY === undefined ? undefined : level.ceilingY - level.floorY;
  if (height && height > 6.6 && height < 13) {
    scale *= 0.3048;
    scalePositions(mesh, 0.3048);
  }
  if (scale === 0.3048) notes.push('The file was in feet. It was converted to metres.');
  else if (scale !== 1) notes.push(`The file was in ${scale === 0.001 ? 'millimetres' : 'centimetres'}. It was converted to metres.`);
  if (height && (height < 1.9 || (height > 4.5 && height <= 6.6)))
    notes.push('The room height looks unusual. Check one real measurement below.');
  if (facesOutward(sampleSurface(mesh, 0.05), level.floorY * (scale === 0.3048 ? 0.3048 : 1))) flipFaces(mesh);
  return { up, scale, notes };
}

function longestSide(p: Float32Array): number {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    min[i % 3] = Math.min(min[i % 3], p[i]);
    max[i % 3] = Math.max(max[i % 3], p[i]);
  }
  return Math.max(...max.map((v, k) => v - min[k]));
}

function scalePositions(mesh: ScanMesh, k: number): void {
  for (let i = 0; i < mesh.positions.length; i++) mesh.positions[i] *= k;
}

const AXIS = { x: 0, y: 1, z: 2 } as const;

/** Floors and ceilings are the largest flat surfaces, about 2.6 m apart. */
function guessUp(samples: SurfaceSamples, yUpIsStandard: boolean): [UpAxis, 1 | -1] {
  const score = (axis: UpAxis) => {
    const a = AXIS[axis];
    const heights = flatHeights(samples, a);
    const near = (d: number) => heights.filter((v) => Math.abs(v - d) < 0.06).length;
    const peaks = findPeaks(heights, samples.area, 0.5)
      .map((d) => ({ d, n: near(d) }))
      .sort((p, q) => q.n - p.n);
    if (!peaks.length) return 0;
    const second = peaks.find((p) => Math.abs(p.d - peaks[0].d) > 1.8);
    const share = (peaks[0].n + (second?.n ?? 0)) / samples.count;
    const usualHeight = second ? 0.2 * Math.exp(-(((Math.abs(second.d - peaks[0].d) - 2.6) / 0.6) ** 2)) : 0;
    return share + usualHeight + (axis === 'y' ? (yUpIsStandard ? 0.2 : 0.03) : 0);
  };
  const up = (['y', 'z', 'x'] as const).slice().sort((a, b) => score(b) - score(a))[0];
  return [up, uprightSign(samples, up)];
}

function flatHeights({ count, position: P, normal: N }: SurfaceSamples, a: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) if (Math.abs(N[i * 3 + a]) > 0.85) out.push(P[i * 3 + a]);
  return out;
}

/** Furniture stands on the floor: the end with more flat clutter close to it is the bottom. */
function uprightSign(samples: SurfaceSamples, axis: UpAxis): 1 | -1 {
  const h = flatHeights(samples, AXIS[axis]).sort((a, b) => a - b);
  if (h.length < 20) return 1;
  const low = h[Math.floor(h.length * 0.02)];
  const high = h[Math.floor(h.length * 0.98)];
  const nearLow = h.filter((v) => v > low + 0.2 && v < low + 1.1).length;
  const nearHigh = h.filter((v) => v < high - 0.2 && v > high - 1.1).length;
  return nearHigh > nearLow * 1.5 ? -1 : 1;
}

/** Rotate (never mirror) so that `sign * axis` becomes +Y. */
function turnUpright(mesh: ScanMesh, up: UpAxis, sign: 1 | -1): void {
  if (up === 'y' && sign === 1) return;
  const map: (x: number, y: number, z: number) => [number, number, number] =
    up === 'z' ? (sign === 1 ? (x, y, z) => [x, z, -y] : (x, y, z) => [x, -z, y])
    : up === 'x' ? (sign === 1 ? (x, y, z) => [-y, x, z] : (x, y, z) => [y, -x, z])
    : (x, y, z) => [x, -y, -z];
  for (const v of [mesh.positions, mesh.normals]) for (let i = 0; i < v.length; i += 3) v.set(map(v[i], v[i + 1], v[i + 2]), i);
}

/** The floor should face up. If it faces down, the file has its surfaces inside out. */
function facesOutward({ count, position: P, normal: N }: SurfaceSamples, floorY: number): boolean {
  let up = 0;
  let down = 0;
  for (let i = 0; i < count; i++) {
    if (P[i * 3 + 1] > floorY + 0.1) continue;
    if (N[i * 3 + 1] > 0.85) up++;
    else if (N[i * 3 + 1] < -0.85) down++;
  }
  return down > up * 1.5;
}

function flipFaces(mesh: ScanMesh): void {
  for (let i = 0; i < mesh.normals.length; i++) mesh.normals[i] = -mesh.normals[i];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const b = mesh.indices[i + 1];
    mesh.indices[i + 1] = mesh.indices[i + 2];
    mesh.indices[i + 2] = b;
  }
}

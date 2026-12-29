import { findPeaks, strongestAngle } from '../capture/planes';
import type { SurfaceSamples } from './surfaceSamples';

/** Finds the floor, the ceiling and the direction the walls run in. */

const RAD = Math.PI / 180;

export interface Levels {
  floorY: number;
  /** Undefined when no ceiling was scanned. */
  ceilingY?: number;
}

/** The floor is the lowest large surface facing up, the ceiling the highest large one facing down. */
export function findLevels({ count, position: P, normal: N, area }: SurfaceSamples): Levels {
  const collect = (side: 1 | -1) => {
    const y: number[] = [];
    for (let i = 0; i < count; i++) if (N[i * 3 + 1] * side > 0.85) y.push(P[i * 3 + 1]);
    const near = (d: number) => y.filter((v) => Math.abs(v - d) < 0.05).length * area;
    return findPeaks(y, area, 0.3).map((d) => ({ y: d, size: near(d) }));
  };
  const up = collect(1);
  const largestUp = Math.max(0, ...up.map((p) => p.size));
  const floors = up.filter((p) => p.size > largestUp * 0.25).sort((a, b) => a.y - b.y);
  let floorY = floors[0]?.y;
  if (floorY === undefined) {
    const y = Array.from({ length: count }, (_, i) => P[i * 3 + 1]).sort((a, b) => a - b);
    floorY = y[Math.floor(count * 0.01)] ?? 0;
  }
  const down = collect(-1).filter((p) => p.y > floorY + 1.9 && p.size > Math.max(0.5, (floors[0]?.size ?? 0) * 0.08));
  const largestDown = Math.max(0, ...down.map((p) => p.size));
  const ceilingY = down.filter((p) => p.size > largestDown * 0.4).sort((a, b) => b.y - a.y)[0]?.y;
  return { floorY, ceilingY };
}

/**
 * Plan rotation that makes the main walls run along x and y (0..90° in, -45..45° out).
 * The histogram peak is refined by finding the angle at which wall points line up into the thinnest sheets.
 */
export function findSquareRotation({ count, position: P, normal: N }: SurfaceSamples): number {
  const angles: number[] = [];
  const wall: number[] = [];
  for (let i = 0; i < count; i++)
    if (Math.abs(N[i * 3 + 1]) < 0.35) {
      angles.push(Math.atan2(N[i * 3 + 2], N[i * 3]));
      wall.push(i);
    }
  if (!wall.length) return 0;
  const rough = strongestAngle(angles, 90).angle;
  const used = wall.filter((_, k) => k % Math.ceil(wall.length / 40_000) === 0);
  const sharpness = (a: number) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const hx = new Map<number, number>();
    const hy = new Map<number, number>();
    for (const i of used) {
      const x = P[i * 3], z = P[i * 3 + 2];
      const alongX = Math.abs(N[i * 3] * c + N[i * 3 + 2] * s) > 0.7;
      const [h, d] = alongX ? [hx, x * c + z * s] : [hy, z * c - x * s];
      const k = Math.round(d / 0.015);
      h.set(k, (h.get(k) ?? 0) + 1);
    }
    let score = 0;
    for (const h of [hx, hy]) for (const v of h.values()) score += v * v;
    return score;
  };
  let best = rough;
  for (const [range, step] of [[3, 0.25], [0.3, 0.05]]) {
    const centre = best;
    let top = -1;
    for (let d = -range; d <= range + 1e-9; d += step) {
      const score = sharpness(centre + d * RAD);
      if (score > top) {
        top = score;
        best = centre + d * RAD;
      }
    }
  }
  const turn = -best;
  return turn - Math.round(turn / (Math.PI / 2)) * (Math.PI / 2);
}

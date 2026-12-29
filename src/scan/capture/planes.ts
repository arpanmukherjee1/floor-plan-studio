import { vertexNormals } from './meshOps';

/**
 * Finds floors, ceilings, table tops and walls in a scan and pulls the vertices near them flat, so the
 * mesh looks built rather than melted. Only for looks: the plan is derived separately in convert/.
 */

const BIN = 0.02; // m
const FULL_PULL = 0.03; // m from the plane that snap completely…
const PULL_REACH = 0.055; // …fading out here. Door and window recesses are deeper and stay.
const DEG = Math.PI / 180;

/**
 * Repeatedly take the strongest peak of a 1D distribution.
 * @param weight m² one entry stands for; peaks below `least` m² end the search
 */
export function findPeaks(values: ArrayLike<number>, weight: number, least: number, separation = 0.16): number[] {
  const hist = new Map<number, number>();
  for (let i = 0; i < values.length; i++) {
    const k = Math.round(values[i] / BIN);
    hist.set(k, (hist.get(k) ?? 0) + 1);
  }
  const reach = Math.round(separation / BIN);
  const peaks: number[] = [];
  while (peaks.length < 60) {
    let best = 0;
    let at = 0;
    for (const k of hist.keys()) {
      let c = 0;
      for (let q = -2; q <= 2; q++) c += hist.get(k + q) ?? 0;
      if (c > best) {
        best = c;
        at = k;
      }
    }
    if (best * weight < least) break;
    let sum = 0;
    let n = 0;
    for (let q = -3; q <= 3; q++) {
      const m = hist.get(at + q) ?? 0;
      sum += m * (at + q);
      n += m;
    }
    peaks.push((sum / n) * BIN);
    for (let q = -reach; q <= reach; q++) hist.delete(at + q);
  }
  return peaks;
}

/** Signed difference between two angles, -PI..PI. */
export function angleDelta(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/**
 * Most common direction in a list of angles, compared modulo `period` degrees
 * (90 = ignore which of the four square directions, 360 = exact facing).
 */
export function strongestAngle(angles: ArrayLike<number>, period: 90 | 360): { angle: number; count: number } {
  const hist = new Float32Array(period);
  for (let i = 0; i < angles.length; i++) hist[Math.floor((angles[i] / DEG + 720) % period)]++;
  let best = 0;
  let at = 0;
  for (let k = 0; k < period; k++) {
    let c = 0;
    for (let q = -6; q <= 6; q++) c += hist[(k + q + period) % period];
    if (c > best) {
      best = c;
      at = k;
    }
  }
  let sum = 0;
  let n = 0;
  for (let q = -8; q <= 8; q++) {
    const c = hist[(at + q + period) % period];
    sum += c * q;
    n += c;
  }
  return { angle: (at + 0.5 + (n ? sum / n : 0)) * DEG, count: best };
}

interface Plane {
  normal: [number, number, number];
  d: number;
  wall: boolean;
}

export function flattenPlanes(P: Float32Array, I: Uint32Array, voxel: number): void {
  const N = vertexNormals(P, I);
  const planes = [...horizontalPlanes(P, N, voxel * voxel), ...wallPlanes(P, N, voxel * voxel)];
  const members = planes.map((p) => supportedVertices(P, N, p, voxel * voxel));
  for (let pass = 0; pass < 3; pass++)
    planes.forEach(({ normal: [nx, ny, nz], d }, k) => {
      for (const i of members[k]) {
        const h = P[i * 3] * nx + P[i * 3 + 1] * ny + P[i * 3 + 2] * nz - d;
        const a = Math.abs(h);
        if (a > PULL_REACH) continue;
        const m = h * (a < FULL_PULL ? 1 : (PULL_REACH - a) / (PULL_REACH - FULL_PULL));
        P[i * 3] -= nx * m;
        P[i * 3 + 1] -= ny * m;
        P[i * 3 + 2] -= nz * m;
      }
    });
}

function horizontalPlanes(P: Float32Array, N: Float32Array, area: number): Plane[] {
  return [1, -1].flatMap((side) => {
    const heights: number[] = [];
    for (let i = 0; i < P.length; i += 3) if (N[i + 1] * side > 0.85) heights.push(P[i + 1] * side);
    return findPeaks(heights, area, 0.3).map((d): Plane => ({ normal: [0, side, 0], d, wall: false }));
  });
}

/** Most rooms are square, so the four main directions go first, then any truly angled walls in what is left. */
function wallPlanes(P: Float32Array, N: Float32Array, area: number): Plane[] {
  let rest: number[] = [];
  const angle = new Float32Array(P.length / 3);
  for (let i = 0; i < angle.length; i++)
    if (Math.abs(N[i * 3 + 1]) < 0.35) {
      rest.push(i);
      angle[i] = Math.atan2(N[i * 3 + 2], N[i * 3]);
    }
  const planes: Plane[] = [];
  const take = (a: number, spread: number, least: number) => {
    const n: Plane['normal'] = [Math.cos(a), 0, Math.sin(a)];
    const dist = (i: number) => P[i * 3] * n[0] + P[i * 3 + 2] * n[2];
    const facing = rest.filter((i) => Math.abs(angleDelta(angle[i], a)) < spread * DEG);
    const found = findPeaks(facing.map(dist), area, least);
    const claimed = new Set(facing.filter((i) => found.some((d) => Math.abs(dist(i) - d) < 0.16)));
    rest = rest.filter((i) => !claimed.has(i));
    planes.push(...found.map((d): Plane => ({ normal: n, d, wall: true })));
    return found.length;
  };
  const base = strongestAngle(rest.map((i) => angle[i]), 90).angle;
  for (let k = 0; k < 4; k++) take(base + (k * Math.PI) / 2, 32, 0.35);
  for (let round = 0; round < 8; round++) {
    const s = strongestAngle(rest.map((i) => angle[i]), 360);
    if (s.count * area < 1.5 || !take(s.angle, 18, 1)) break;
  }
  return planes;
}

/** Vertices close to a plane, limited to 25 cm patches where the plane really exists. */
function supportedVertices(P: Float32Array, N: Float32Array, { normal: n, d, wall }: Plane, area: number): number[] {
  const PATCH = 0.25;
  const along = wall ? [-n[2], n[0]] : [1, 0];
  const patch = (i: number) => {
    const u = Math.floor((P[i * 3] * along[0] + P[i * 3 + 2] * along[1]) / PATCH) + 2000;
    const v = Math.floor(P[i * 3 + (wall ? 1 : 2)] / PATCH) + 2000;
    return u * 4096 + v;
  };
  const near: number[] = [];
  const support = new Map<number, number>();
  for (let i = 0; i < P.length / 3; i++) {
    const h = Math.abs(P[i * 3] * n[0] + P[i * 3 + 1] * n[1] + P[i * 3 + 2] * n[2] - d);
    const facing = N[i * 3] * n[0] + N[i * 3 + 1] * n[1] + N[i * 3 + 2] * n[2];
    if (h > PULL_REACH || facing < 0.4) continue;
    near.push(i);
    if (h < 0.05 && facing > 0.75) support.set(patch(i), (support.get(patch(i)) ?? 0) + 1);
  }
  const need = ((PATCH * PATCH) / area) * 0.35;
  return near.filter((i) => {
    const k = patch(i);
    return [k, k + 4096, k - 4096, k + 1, k - 1].some((o) => (support.get(o) ?? 0) > need);
  });
}

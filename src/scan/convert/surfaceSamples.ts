import type { ScanMesh } from '../types';

/**
 * Evenly spread points over a scan's surface, each with a normal and colour. The detectors work on these
 * instead of vertices, so a dense phone mesh and a coarse CAD-like import behave the same.
 */
export interface SurfaceSamples {
  count: number;
  /** x (plan x), y (height), z (plan y) */
  position: Float32Array;
  normal: Float32Array;
  color?: Uint8Array;
  /** m² one sample stands for */
  area: number;
}

const MAX_SAMPLES = 500_000;

export function sampleSurface(mesh: ScanMesh, spacing = 0.03): SurfaceSamples {
  const { positions: P, normals: N, indices: I, colors: C } = mesh;
  let total = 0;
  const areas = new Float32Array(I.length / 3);
  for (let t = 0; t < areas.length; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    areas[t] = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (Number.isFinite(areas[t])) total += areas[t];
    else areas[t] = 0;
  }
  const area = Math.max(spacing * spacing, total / MAX_SAMPLES);
  const capacity = Math.ceil(total / area) + 1;
  const position = new Float32Array(capacity * 3);
  const normal = new Float32Array(capacity * 3);
  const color = C ? new Uint8Array(capacity * 3) : undefined;
  let count = 0;
  let carry = 0;
  let sequence = 0;
  for (let t = 0; t < areas.length; t++) {
    carry += areas[t] / area;
    while (carry >= 1 && count < capacity) {
      carry -= 1;
      // low-discrepancy pair folded into the triangle
      let r = (++sequence * 0.7548776662466927) % 1;
      let s = (sequence * 0.5698402909980532) % 1;
      if (r + s > 1) {
        r = 1 - r;
        s = 1 - s;
      }
      const w = [1 - r - s, r, s];
      for (let c = 0; c < 3; c++) {
        let p = 0, n = 0, k = 0;
        for (let e = 0; e < 3; e++) {
          const i = I[t * 3 + e] * 3 + c;
          p += P[i] * w[e];
          n += N[i] * w[e];
          if (C) k += C[i] * w[e];
        }
        position[count * 3 + c] = p;
        normal[count * 3 + c] = n;
        if (color) color[count * 3 + c] = k;
      }
      const o = count * 3;
      const l = Math.hypot(normal[o], normal[o + 1], normal[o + 2]) || 1;
      for (let c = 0; c < 3; c++) normal[o + c] /= l;
      count++;
    }
  }
  return { count, position, normal, color, area };
}

/** Rotate by a plan angle about the vertical axis and move the floor to height 0. In place. */
export function levelSamples({ count, position: P, normal: N }: SurfaceSamples, rotation: number, floorY: number): void {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  for (let i = 0; i < count * 3; i += 3) {
    for (const v of [P, N]) {
      const x = v[i];
      const z = v[i + 2];
      v[i] = c * x - s * z;
      v[i + 2] = s * x + c * z;
    }
    P[i + 1] -= floorY;
  }
}

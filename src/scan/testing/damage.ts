import type { RoomScan } from '../types';
import { seededRandom } from './demoWalk';

/** Scans as people really make them: never looked higher than `above`, `holes` spots of 15 to 50 cm missed. */
export function damage(scan: RoomScan, { above = Infinity, holes = 0 }: { above?: number; holes?: number }): RoomScan {
  const { positions: P, indices: I } = scan.mesh;
  const random = seededRandom(9);
  const spots = Array.from({ length: holes }, () => {
    const i = Math.floor((random() * P.length) / 3) * 3;
    return { x: P[i], y: P[i + 1], z: P[i + 2], r: 0.15 + random() * 0.35 };
  });
  const indices: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const i = I[t] * 3;
    if (P[i + 1] > above || spots.some((s) => Math.hypot(s.x - P[i], s.y - P[i + 1], s.z - P[i + 2]) < s.r)) continue;
    indices.push(I[t], I[t + 1], I[t + 2]);
  }
  return { ...scan, mesh: { ...scan.mesh, indices: Uint32Array.from(indices) } };
}

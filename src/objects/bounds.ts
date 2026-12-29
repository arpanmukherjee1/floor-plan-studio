import type { CustomObject, CustomPart } from '../types/model';

/** Half-extents of a rotated part's box. */
function halfExtents(p: CustomPart): [number, number, number] {
  const [cx, sx] = [Math.cos(p.rotation.x), Math.sin(p.rotation.x)];
  const [cy, sy] = [Math.cos(p.rotation.y), Math.sin(p.rotation.y)];
  const [cz, sz] = [Math.cos(p.rotation.z), Math.sin(p.rotation.z)];
  const rows = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const s = [p.size.x / 2, p.size.y / 2, p.size.z / 2];
  return rows.map((r) => Math.abs(r[0]) * s[0] + Math.abs(r[1]) * s[1] + Math.abs(r[2]) * s[2]) as [number, number, number];
}

/** Size of the object around its own origin (origin = footprint centre), for plan symbols and picking. */
export function customObjectSize(o: CustomObject | undefined): { w: number; d: number; h: number } {
  let w = 0.1, d = 0.1, h = 0.05;
  for (const p of o?.parts ?? []) {
    if (p.hidden) continue;
    const [ex, ey, ez] = halfExtents(p);
    w = Math.max(w, 2 * (Math.abs(p.position.x) + ex));
    d = Math.max(d, 2 * (Math.abs(p.position.z) + ez));
    h = Math.max(h, p.position.y + ey);
  }
  return { w, d, h };
}

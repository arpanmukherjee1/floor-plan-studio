import { DEMO, type Box } from './demoFlat';

/** Minimal ray tracer over boxes: distances for the simulated depth camera, colours for its photos. */

export interface RayHit {
  t: number;
  box: Box;
  axis: 0 | 1 | 2;
}

export function castRay(boxes: Box[], origin: readonly number[], dir: readonly number[]): RayHit | null {
  let best: RayHit | null = null;
  const ix = 1 / dir[0], iy = 1 / dir[1], iz = 1 / dir[2];
  for (const b of boxes) {
    const x0 = (b.min[0] - origin[0]) * ix, x1 = (b.max[0] - origin[0]) * ix;
    const y0 = (b.min[1] - origin[1]) * iy, y1 = (b.max[1] - origin[1]) * iy;
    const z0 = (b.min[2] - origin[2]) * iz, z1 = (b.max[2] - origin[2]) * iz;
    const tx = Math.min(x0, x1), ty = Math.min(y0, y1), tz = Math.min(z0, z1);
    const near = Math.max(tx, ty, tz);
    if (near <= 1e-4 || (best && near >= best.t)) continue;
    if (near > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))) continue;
    best = { t: near, box: b, axis: near === tx ? 0 : near === ty ? 1 : 2 };
  }
  return best;
}

const SKY: [number, number, number] = [214, 228, 242];
const hash = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** sRGB colour of whatever a ray hits, with simple daylight from the north windows. */
export function shadeHit(hit: RayHit | null, origin: readonly number[], dir: readonly number[]): [number, number, number] {
  if (!hit) return SKY;
  const x = origin[0] + dir[0] * hit.t, y = origin[1] + dir[1] * hit.t, z = origin[2] + dir[2] * hit.t;
  let k = 1;
  if (hit.box.look === 'planks') {
    const row = Math.floor(z / 0.19);
    const plank = Math.floor(x / 1.8 + hash(row) * 3);
    k = 0.88 + 0.2 * hash(row * 31 + plank) + 0.05 * Math.sin(z * 260 + Math.sin(x * 9) * 3);
    if (z / 0.19 - row < 0.025) k *= 0.7;
  } else if (hit.box.look === 'wood') k = 0.94 + 0.08 * Math.sin((x + z) * 22 + Math.sin(y * 14) * 3);
  else if (hit.box.look === 'fabric') k = 0.95 + 0.07 * hash(Math.floor(x * 90) + Math.floor((y + z) * 90) * 57);

  const facing = hit.axis === 1 ? (dir[1] < 0 ? 1 : 0.9) : hit.axis === 2 ? (dir[2] < 0 ? 0.98 : 0.84) : 0.91;
  const daylight = 1.04 - 0.035 * Math.max(0, z);
  // corners are a little darker
  const { living: L, bedroom: B } = DEMO;
  const gaps = [y, DEMO.height - y, Math.abs(x - L.x0), Math.abs(x - L.x1), Math.abs(x - B.x0), Math.abs(x - B.x1), Math.abs(z - L.z0), Math.abs(z - L.z1)];
  gaps.sort((a, b) => a - b);
  const corner = 1 - 0.16 * Math.exp(-gaps[1] / 0.14);
  const light = k * facing * daylight * corner;
  return [hit.box.color[0] * light, hit.box.color[1] * light, hit.box.color[2] * light];
}

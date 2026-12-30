import type { Raster } from '../types';
import { otsu, type Ink } from './ink';

/** Turning a crooked page upright, and flattening a photo taken at an angle. */

const RAD = Math.PI / 180;

/** Angle to turn the drawing by, so that most of its lines run along the page. Within ±45°. */
export function skewAngle(ink: Ink): number {
  const { width: w, height: h, data } = ink;
  const points: number[] = [];
  let ink1 = 0;
  for (let i = 0; i < data.length; i += 7) ink1 += data[i];
  // picked at random: a regular pattern of samples has directions of its own
  const share = Math.min(1, 24000 / (ink1 * 7 + 1));
  let seed = 1;
  for (let i = 0; i < data.length; i++) {
    if (!data[i]) continue;
    seed = (seed * 1664525 + 1013904223) >>> 0;
    // and shaken by half a pixel, as the pixel grid itself lines up at 45°
    if (seed / 2 ** 32 < share) points.push((i % w) - w / 2 + ((seed >>> 3) % 97) / 97, Math.floor(i / w) - h / 2 + ((seed >>> 7) % 89) / 89);
  }
  if (points.length < 200) return 0;
  const reach = Math.ceil(Math.hypot(w, h) / 2) + 2;
  const across = new Float32Array(reach * 2);
  const down = new Float32Array(reach * 2);
  const sharpness = (angle: number) => {
    across.fill(0);
    down.fill(0);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let i = 0; i < points.length; i += 2) {
      across[Math.round(points[i] * c - points[i + 1] * s) + reach]++;
      down[Math.round(points[i] * s + points[i + 1] * c) + reach]++;
    }
    let sum = 0;
    for (let i = 1; i < across.length; i++) sum += (across[i] - across[i - 1]) ** 2 + (down[i] - down[i - 1]) ** 2;
    return sum;
  };
  const best = (from: number, to: number, by: number) => {
    let angle = 0;
    let top = -1;
    for (let a = from; a <= to + 1e-9; a += by) {
      const v = sharpness(a) * (Math.abs(a) < 1e-9 ? 1.02 : 1); // no reason to turn: don't
      if (v > top) [top, angle] = [v, a];
    }
    return angle;
  };
  const coarse = best(-45 * RAD, 45 * RAD, 0.5 * RAD);
  const fine = best(coarse - 0.6 * RAD, coarse + 0.6 * RAD, 0.1 * RAD);
  const angle = best(fine - 0.1 * RAD, fine + 0.1 * RAD, 0.02 * RAD);
  return Math.abs(angle) < 0.06 * RAD ? 0 : angle;
}

export function turnedSize(w: number, h: number, angle: number): { width: number; height: number } {
  if (!angle) return { width: w, height: h };
  const c = Math.abs(Math.cos(angle));
  const s = Math.abs(Math.sin(angle));
  return { width: Math.ceil(w * c + h * s), height: Math.ceil(w * s + h * c) };
}

/** Turned about the middle, onto a page big enough to hold it all. */
export function turn(p: Raster, angle: number, paper = 255): Raster {
  if (!angle) return p;
  const size = turnedSize(p.width, p.height, angle);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return sample(p, size.width, size.height, (x, y) => {
    const dx = x - size.width / 2;
    const dy = y - size.height / 2;
    return [dx * c + dy * s + p.width / 2, -dx * s + dy * c + p.height / 2];
  }, paper);
}

/** Picture made by looking up, for each new pixel centre, where it comes from. */
export function sample(p: Raster, width: number, height: number, from: (x: number, y: number) => [number, number], paper = 255): Raster {
  const data = new Uint8Array(width * height);
  const { width: w, height: h, data: src } = p;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [sx, sy] = from(x + 0.5, y + 0.5);
      const px = sx - 0.5;
      const py = sy - 0.5;
      const x0 = Math.floor(px);
      const y0 = Math.floor(py);
      if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) {
        data[y * width + x] = paper;
        continue;
      }
      const fx = px - x0;
      const fy = py - y0;
      const i = y0 * w + x0;
      data[y * width + x] = (src[i] * (1 - fx) + src[i + 1] * fx) * (1 - fy) + (src[i + w] * (1 - fx) + src[i + w + 1] * fx) * fy;
    }
  return { width, height, data };
}

/** Corners as x, y pairs: top left, top right, bottom right, bottom left. */
export type Corners = [number, number, number, number, number, number, number, number];

/** Size of the flat page behind a photographed quad. */
export function pageSize(q: Corners, longest: number): { width: number; height: number } {
  const side = (a: number, b: number) => Math.hypot(q[a * 2] - q[b * 2], q[a * 2 + 1] - q[b * 2 + 1]);
  const w = (side(0, 1) + side(3, 2)) / 2;
  const h = (side(1, 2) + side(0, 3)) / 2;
  const k = Math.min(1.5, longest / Math.max(w, h));
  return { width: Math.max(8, Math.round(w * k)), height: Math.max(8, Math.round(h * k)) };
}

/** Maps flat-page pixels to the photo: the projective map that takes the page corners to `q`. */
export function pageToPhoto(q: Corners, width: number, height: number): (x: number, y: number) => [number, number] {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
  const [dx1, dx2, sx] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3];
  const [dy1, dy2, sy] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3];
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det;
  const k = (dx1 * sy - sx * dy1) / det;
  const [a, b, d, e] = [x1 - x0 + g * x1, x3 - x0 + k * x3, y1 - y0 + g * y1, y3 - y0 + k * y3];
  return (px, py) => {
    const u = px / width;
    const v = py / height;
    const n = g * u + k * v + 1;
    return [(a * u + b * v + x0) / n, (d * u + e * v + y0) / n];
  };
}

/** Corners of a sheet of paper lying on something darker, or null when the page fills the picture. */
export function findSheet(p: Raster): Corners | null {
  const k = Math.max(1, Math.round(Math.max(p.width, p.height) / 320));
  const w = Math.floor(p.width / k);
  const h = Math.floor(p.height / k);
  const small = new Uint8Array(w * h);
  const counts = new Float64Array(256);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (let j = 0; j < k; j += 2) for (let i = 0; i < k; i += 2) v = Math.max(v, p.data[(y * k + j) * p.width + x * k + i]);
      small[y * w + x] = v;
      counts[v]++;
    }
  const limit = otsu(counts);
  // the sheet: the bright patch around the middle
  const seen = new Uint8Array(w * h);
  let best: { size: number; q: number[] } | null = null;
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || small[start] < limit) continue;
    const stack = [start];
    seen[start] = 1;
    let size = 0;
    const ends = [Infinity, 0, 0, -Infinity, 0, 0, -Infinity, 0, 0, Infinity, 0, 0]; // smallest x+y, largest x-y, largest x+y, smallest x-y
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      const y = (i - x) / w;
      size++;
      if (x + y < ends[0]) ends.splice(0, 3, x + y, x, y);
      if (x - y > ends[3]) ends.splice(3, 3, x - y, x + 1, y);
      if (x + y > ends[6]) ends.splice(6, 3, x + y, x + 1, y + 1);
      if (x - y < ends[9]) ends.splice(9, 3, x - y, x, y + 1);
      for (const [n, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, y > 0], [i + w, y < h - 1]] as const)
        if (ok && !seen[n] && small[n] >= limit) {
          seen[n] = 1;
          stack.push(n);
        }
    }
    if (!best || size > best.size) best = { size, q: [ends[1], ends[2], ends[4], ends[5], ends[7], ends[8], ends[10], ends[11]] };
  }
  if (!best || best.size < w * h * 0.2 || best.size > w * h * 0.96) return null;
  const q = best.q;
  let area = 0;
  for (let i = 0; i < 4; i++) area += q[i * 2] * q[((i + 1) % 4) * 2 + 1] - q[((i + 1) % 4) * 2] * q[i * 2 + 1];
  area = Math.abs(area) / 2;
  if (best.size < area * 0.85 || area < w * h * 0.2) return null; // not a sheet
  // the sheet ends in a clear step towards something darker; a shadow fades
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : small[Math.floor(y) * w + Math.floor(x)]);
  const middle = [(q[0] + q[2] + q[4] + q[6]) / 4, (q[1] + q[3] + q[5] + q[7]) / 4];
  const step = Math.max(w, h) * 0.015;
  let edges = 0;
  for (let i = 0; i < 4; i++) {
    const [x0, y0, x1, y1] = [q[i * 2], q[i * 2 + 1], q[((i + 1) % 4) * 2], q[((i + 1) % 4) * 2 + 1]];
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    let [nx, ny] = [(y1 - y0) / l, -(x1 - x0) / l];
    if (nx * (x0 - middle[0]) + ny * (y0 - middle[1]) < 0) [nx, ny] = [-nx, -ny];
    let [seen, clear] = [0, 0];
    for (let t = 0.1; t < 0.95; t += 0.05) {
      const [x, y] = [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
      const [inner, outer] = [at(x - nx * step, y - ny * step), at(x + nx * step, y + ny * step)];
      if (inner < 0 || outer < 0) continue;
      seen++;
      if (inner - outer > 30) clear++;
    }
    if (seen > 8 && clear > seen * 0.7) edges++;
  }
  if (edges < 2) return null;
  return q.map((v) => v * k) as Corners;
}

import type { Raster } from '../types';

/** Grey picture -> what is drawn on it. 1 = ink. */
export interface Ink {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Evens out shadows and paper colour, then splits ink from paper. */
export function findInk(picture: Raster): Ink {
  const { width: w, height: h } = picture;
  const grey = darkPage(picture) ? picture.data.map((v) => 255 - v) : picture.data;
  const paper = paperBrightness(grey, w, h);
  const flat = new Uint8Array(w * h);
  const counts = new Float64Array(256);
  const { block, cols, rows, light } = paper;
  for (let y = 0; y < h; y++) {
    const gy = Math.max(0, Math.min(rows - 1.001, (y + 0.5) / block - 0.5));
    const y0 = Math.floor(gy);
    const fy = rows > 1 ? gy - y0 : 0;
    const below = Math.min(rows - 1, y0 + 1);
    for (let x = 0; x < w; x++) {
      const gx = Math.max(0, Math.min(cols - 1.001, (x + 0.5) / block - 0.5));
      const x0 = Math.floor(gx);
      const fx = cols > 1 ? gx - x0 : 0;
      const right = Math.min(cols - 1, x0 + 1);
      const top = light[y0 * cols + x0] * (1 - fx) + light[y0 * cols + right] * fx;
      const bottom = light[below * cols + x0] * (1 - fx) + light[below * cols + right] * fx;
      const v = Math.min(255, (grey[y * w + x] * 250) / Math.max(40, top * (1 - fy) + bottom * fy)) | 0;
      flat[y * w + x] = v;
      counts[v]++;
    }
  }
  const limit = Math.max(140, Math.min(205, otsu(counts)));
  const data = flat.map((v) => (v < limit ? 1 : 0));
  return { width: w, height: h, data: noisy(data, w, h) ? majority(data, w, h) : data };
}

function darkPage({ data }: Raster): boolean {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 97) {
    sum += data[i];
    n++;
  }
  return sum / n < 90;
}

/** Brightness of the paper around each spot: bright end of every block, spread over its neighbours. */
function paperBrightness(grey: Uint8Array, w: number, h: number) {
  const block = Math.max(16, Math.round(Math.max(w, h) / 60));
  const cols = Math.ceil(w / block);
  const rows = Math.ceil(h / block);
  const bright = new Float32Array(cols * rows);
  const counts = new Uint32Array(256);
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      counts.fill(0);
      let n = 0;
      for (let y = r * block; y < Math.min(h, (r + 1) * block); y += 2)
        for (let x = c * block; x < Math.min(w, (c + 1) * block); x += 2) {
          counts[grey[y * w + x]]++;
          n++;
        }
      let left = n * 0.12;
      let v = 255;
      while (v > 0 && (left -= counts[v]) > 0) v--;
      bright[r * cols + c] = v;
    }
  const spread = (from: Float32Array, mix: (values: number[]) => number) => {
    const out = new Float32Array(from.length);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const near: number[] = [];
        for (let y = Math.max(0, r - 1); y <= Math.min(rows - 1, r + 1); y++)
          for (let x = Math.max(0, c - 1); x <= Math.min(cols - 1, c + 1); x++) near.push(from[y * cols + x]);
        out[r * cols + c] = mix(near);
      }
    return out;
  };
  const light = spread(spread(bright, (v) => Math.max(...v)), (v) => v.reduce((a, b) => a + b, 0) / v.length);
  return { block, cols, rows, light };
}

/** Brightness that best separates two groups. */
export function otsu(counts: ArrayLike<number>): number {
  let total = 0;
  let sum = 0;
  for (let i = 0; i < 256; i++) {
    total += counts[i];
    sum += i * counts[i];
  }
  let below = 0;
  let sumBelow = 0;
  let best = 0;
  let from = 128;
  let to = 128;
  for (let i = 0; i < 256; i++) {
    below += counts[i];
    if (!below || below === total) continue;
    sumBelow += i * counts[i];
    const gap = sumBelow / below - (sum - sumBelow) / (total - below);
    const score = below * (total - below) * gap * gap;
    if (score > best * 1.000001) {
      best = score;
      from = to = i;
    } else if (score >= best * 0.999999) to = i;
  }
  return (from + to) / 2 + 1;
}

/** Many single dots: a photo in poor light, or a rough scan. */
function noisy(d: Uint8Array, w: number, h: number): boolean {
  let single = 0;
  let ink = 0;
  for (let y = 1; y < h - 1; y += 3)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!d[i]) continue;
      ink++;
      if (!d[i - 1] && !d[i + 1] && !d[i - w] && !d[i + w]) single++;
    }
  return ink > 0 && single / ink > 0.03;
}

function majority(d: Uint8Array, w: number, h: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(d.length);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const n = d[i - w - 1] + d[i - w] + d[i - w + 1] + d[i - 1] + d[i] + d[i + 1] + d[i + w - 1] + d[i + w] + d[i + w + 1];
      out[i] = n >= 4 ? 1 : 0;
    }
  return out;
}

export function transpose(ink: Ink): Ink {
  const { width: w, height: h, data } = ink;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[x * h + y] = data[y * w + x];
  return { width: h, height: w, data: out };
}

/** Fills gaps of a pixel or two, which turns a fine hatch into a solid wall. */
export function closeGaps({ width: w, height: h, data }: Ink): Ink {
  const spread = (d: Uint8Array, keep: 0 | 1) => {
    const out = new Uint8Array(d.length).fill(1 - keep);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const any = d[i] === keep || d[i - 1] === keep || d[i + 1] === keep || d[i - w] === keep || d[i + w] === keep || d[i - w - 1] === keep || d[i - w + 1] === keep || d[i + w - 1] === keep || d[i + w + 1] === keep;
        out[i] = any ? keep : 1 - keep;
      }
    return out;
  };
  return { width: w, height: h, data: spread(spread(data, 1), 0) };
}

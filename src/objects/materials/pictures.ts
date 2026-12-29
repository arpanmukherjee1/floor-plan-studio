/**
 * What an uploaded picture is good for, and relief made from an ordinary photo. Pure: works on RGBA bytes.
 */

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const luma = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

/** Normal maps are mostly (128, 128, 255). */
export function isNormalMap({ data }: Pixels): boolean {
  const sum = [0, 0, 0];
  const step = Math.max(1, Math.floor(data.length / 4 / 4096)) * 4;
  let n = 0;
  for (let i = 0; i < data.length; i += step, n++) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
  const [r, g, b] = sum.map((v) => v / n);
  return Math.abs(r - 128) < 24 && Math.abs(g - 128) < 24 && b > 200;
}

/** Do opposite borders meet without a visible joint? Compared with how much neighbouring rows differ anyway. */
export function isSeamless({ data, width: w, height: h }: Pixels): boolean {
  const px = (x: number, y: number) => luma(data, (y * w + x) * 4);
  const mean = (n: number, f: (i: number) => number) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += f(i);
    return s / n;
  };
  const okX = mean(h, (y) => Math.abs(px(0, y) - px(w - 1, y))) < 6 + 2 * mean(h, (y) => Math.abs(px(0, y) - px(1, y)));
  const okY = mean(w, (x) => Math.abs(px(x, 0) - px(x, h - 1))) < 6 + 2 * mean(w, (x) => Math.abs(px(x, 0) - px(x, 1)));
  return okX && okY;
}

/** Normal map from a photo or height map: light is high, dark is low. Wraps at the borders. +Y up, as three expects. */
export function reliefFrom({ data, width: w, height: h }: Pixels, strength = 2): Pixels {
  const lum = new Float32Array(w * h);
  for (let i = 0; i < lum.length; i++) lum[i] = luma(data, i * 4) / 255;
  const at = (x: number, y: number) => lum[((y + h) % h) * w + ((x + w) % w)];
  const out = new Uint8ClampedArray(data.length);
  // the slope over one picture, not one pixel: large and small versions of a photo get the same relief
  const k = (strength * Math.min(w, h)) / 512;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) * k;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) * k;
      const l = Math.hypot(dx, dy, 1);
      out.set([128 - (dx / l) * 127, 128 + (dy / l) * 127, 128 + 127 / l, 255], (y * w + x) * 4);
    }
  return { data: out, width: w, height: h };
}

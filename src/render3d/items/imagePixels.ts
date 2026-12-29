import type { Texture } from 'three';

/** CPU copy of a texture for look-ups while cutting up and refinishing scans. */
export interface Pixels {
  /** Colour at a UV, 0..255 per channel. */
  at(u: number, v: number): [number, number, number];
  average(): [number, number, number];
}

const SIZE = 512;
const cache = new WeakMap<Texture, Pixels>();

export function imagePixels(texture: Texture): Pixels {
  let p = cache.get(texture);
  if (p) return p;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(texture.image as CanvasImageSource, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const wrap = (i: number) => ((i % SIZE) + SIZE) % SIZE;
  p = {
    at(u, v) {
      const x = u * SIZE - 0.5, y = (texture.flipY ? 1 - v : v) * SIZE - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y);
      const out: [number, number, number] = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const w = (dx ? x - x0 : 1 - x + x0) * (dy ? y - y0 : 1 - y + y0);
        const i = (wrap(y0 + dy) * SIZE + wrap(x0 + dx)) * 4;
        for (let c = 0; c < 3; c++) out[c] += data[i + c] * w;
      }
      return out;
    },
    average() {
      const sum: [number, number, number] = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < data.length; i += 64, n++) for (let c = 0; c < 3; c++) sum[c] += data[i + c];
      return [sum[0] / n, sum[1] / n, sum[2] / n];
    },
  };
  cache.set(texture, p);
  return p;
}

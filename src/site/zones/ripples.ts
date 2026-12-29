import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, type Texture } from 'three';

/** Seamless normal map of light wind ripples: a sum of waves that all fit the tile exactly. */

const SIZE = 256;
const TILE = 2.4; // m
/** [cycles across, cycles along, height, phase] */
const WAVES = [
  [2, 1, 1, 0.3],
  [-1, 3, 0.8, 1.9],
  [4, -3, 0.45, 4.1],
  [5, 4, 0.4, 2.2],
  [-7, 3, 0.25, 0.9],
  [3, 9, 0.22, 5.3],
  [11, -5, 0.13, 3.3],
  [-9, -12, 0.1, 1.2],
];

let cached: Texture | null = null;

export function rippleNormals(): Texture {
  if (cached) return cached;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      let dx = 0;
      let dy = 0;
      const u = (x / SIZE) * Math.PI * 2;
      const v = (y / SIZE) * Math.PI * 2;
      for (const [a, b, h, phase] of WAVES) {
        const slope = h * Math.cos(a * u + b * v + phase + 0.8 * Math.sin(u + phase) + 0.6 * Math.sin(v - phase));
        dx += slope * a * 0.12;
        dy += slope * b * 0.12;
      }
      const l = Math.hypot(dx, dy, 1);
      const i = (y * SIZE + x) * 4;
      data[i] = 127.5 * (1 - dx / l);
      data[i + 1] = 127.5 * (1 - dy / l);
      data[i + 2] = 127.5 * (1 + 1 / l);
      data[i + 3] = 255;
    }
  cached = new DataTexture(data, SIZE, SIZE, RGBAFormat);
  cached.wrapS = cached.wrapT = RepeatWrapping;
  cached.magFilter = LinearFilter;
  cached.minFilter = LinearMipmapLinearFilter;
  cached.generateMipmaps = true;
  cached.repeat.setScalar(1 / TILE);
  cached.needsUpdate = true;
  return cached;
}

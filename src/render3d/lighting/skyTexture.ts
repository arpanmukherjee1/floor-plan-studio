/**
 * Builds the sky image that lights the scene: a photographed HDRI, turned so its sun sits where the clock
 * says, with the sun disc removed (a real light replaces it, so it can cast shadows), brightness normalised
 * to SunState.skyLevel, and a plausible ground below the horizon.
 */
import { DataTexture, DataUtils, EquirectangularReflectionMapping, FloatType, HalfFloatType, LinearFilter, LinearSRGBColorSpace, RGBAFormat } from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import type { SkyPreset } from '../../types/model';
import { assetUrl } from '../materials';
import type { Rgb, SunState } from './sunPosition';

const FILES = {
  day: 'kloofendal_48d_partly_cloudy_puresky_1k',
  sunset: 'qwantani_sunset_puresky_1k',
  garden: 'suburban_garden_1k',
};
type Photo = keyof typeof FILES;

/** An HDRI analysed once: top row first, RGBA floats. */
interface SkyPhoto {
  width: number;
  height: number;
  data: Float32Array;
  sunColumn: number;
  /** Cosine-weighted average radiance of the upper half, sun removed. */
  level: Rgb;
}

const photos = new Map<Photo, Promise<SkyPhoto>>();

function loadPhoto(name: Photo): Promise<SkyPhoto> {
  let p = photos.get(name);
  if (!p) {
    p = new HDRLoader().setDataType(FloatType).loadAsync(assetUrl(`hdri/${FILES[name]}.hdr`)).then((t) => {
      const image = t.image as unknown as { width: number; height: number; data: Float32Array };
      t.dispose();
      return analyse(image.width, image.height, image.data);
    });
    p.catch(() => photos.delete(name));
    photos.set(name, p);
  }
  return p;
}

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function analyse(width: number, height: number, data: Float32Array): SkyPhoto {
  // Average first, then flatten everything much brighter than it: that is the sun and its glare.
  const average = (limit: number): Rgb => {
    const sum = [0, 0, 0];
    let weight = 0;
    for (let y = 0; y < height / 2; y++) {
      const el = (0.5 - (y + 0.5) / height) * Math.PI;
      const w = Math.cos(el) * Math.sin(el);
      for (let x = 0; x < width; x += 2) {
        const i = (y * width + x) * 4;
        const k = w * Math.min(1, limit / Math.max(1e-6, lum(data[i], data[i + 1], data[i + 2])));
        for (let c = 0; c < 3; c++) sum[c] += data[i + c] * k;
        weight += w;
      }
    }
    return sum.map((s) => s / weight) as Rgb;
  };
  const rough = average(1e9);
  const limit = 5 * lum(...average(4 * lum(...rough)));
  const columns = new Float32Array(width);
  for (let y = 0; y < height / 2; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const l = lum(data[i], data[i + 1], data[i + 2]);
      columns[x] += l > limit ? l : 0;
      if (l > limit) for (let c = 0; c < 3; c++) data[i + c] *= limit / l;
    }
  let sunColumn = 0;
  for (let x = 1; x < width; x++) if (columns[x] > columns[sunColumn]) sunColumn = x;
  return { width, height, data, sunColumn, level: average(1e9) };
}

const photoOf = (preset: SkyPreset): Photo => (preset === 'garden' ? 'garden' : preset === 'sunset' ? 'sunset' : 'day');

/** Starts the download early: every shader waits for the sky. */
export function preloadSky(preset: SkyPreset): void {
  loadPhoto(photoOf(preset)).catch(() => undefined); // reported when it is needed
}

export async function buildSky(preset: SkyPreset, sun: SunState): Promise<DataTexture> {
  const main = photoOf(preset);
  const a = await loadPhoto(main);
  // An evening under the day sky borrows the colours of the sunset photo.
  const dusk = main === 'day' && !sun.night ? Math.max(0, Math.min(1, (14 - sun.elevation) / 10)) : 0;
  const b = dusk > 0 ? await loadPhoto('sunset') : null;

  const { width, height } = a;
  const out = new Uint16Array(width * height * 4);
  const [dx, , dz] = sun.direction;
  // three.js: u = atan2(z, x) / 2pi + 0.5
  const sunU = Math.atan2(dz, dx) / (2 * Math.PI) + 0.5;
  const shift = (p: SkyPhoto) => ((p.sunColumn - Math.round(sunU * width)) % width) + width;
  const shiftA = shift(a);
  const shiftB = b ? shift(b) : 0;
  const gain = (p: SkyPhoto, share: number) =>
    sun.skyTint.map((t) => (t * share * sun.skyLevel) / lum(...p.level)) as Rgb;
  const gainA = gain(a, 1 - dusk);
  const gainB = b ? gain(b, dusk) : null;

  const hasGround = main === 'garden';
  const sunOnGround = Math.max(0, sun.direction[1]) * sun.irradiance / Math.PI;
  const ground = [0.19, 0.2, 0.14].map((albedo, c) => albedo * (sun.skyLevel * sun.skyTint[c] + sunOnGround * sun.color[c]));
  const horizonRow = Math.floor(height / 2) - 3;

  for (let y = 0; y < height; y++) {
    const below = hasGround ? 0 : Math.max(0, (y - horizonRow) / (height * 0.12));
    const g = Math.min(1, below) ** 0.6;
    const row = hasGround ? y : Math.min(y, horizonRow);
    const target = (height - 1 - y) * width; // DataTexture rows run bottom to top
    for (let x = 0; x < width; x++) {
      const i = (row * width + ((x + shiftA) % width)) * 4;
      const j = (row * width + ((x + shiftB) % width)) * 4;
      const o = (target + x) * 4;
      for (let c = 0; c < 3; c++) {
        let v = a.data[i + c] * gainA[c];
        if (gainB) v += b!.data[j + c] * gainB[c];
        out[o + c] = DataUtils.toHalfFloat(Math.min(65000, v * (1 - g) + ground[c] * g));
      }
      out[o + 3] = 15360; // 1.0
    }
  }
  const t = new DataTexture(out, width, height, RGBAFormat, HalfFloatType);
  t.mapping = EquirectangularReflectionMapping;
  t.colorSpace = LinearSRGBColorSpace;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

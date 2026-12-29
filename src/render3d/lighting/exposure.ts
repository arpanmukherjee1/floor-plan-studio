/** Automatic exposure, like a photographer who meters each room once instead of a camera that pumps. */
import type { SunState } from './sunPosition';

/** Scene brightness that lands on a well lit but not glaring picture. */
const KEY = 0.46;
/** Below 1: dim places stay a little dim. */
const ADAPTATION = 0.97;
/** Brightest an average patch of sky may get in the picture. */
const SKY_KEY = 0.69;
const LIMITS = [0.05, 14] as const;
/** How much of a colour cast (warm lamps, timber bounce) is balanced out, so white walls read as white. */
const WHITE_BALANCE = 0.85;

export function exposureFor(averageLuminance: number): number {
  const e = KEY * Math.max(averageLuminance, 1e-4) ** -ADAPTATION;
  return Math.max(LIMITS[0], Math.min(LIMITS[1], e));
}

/** What the camera is set to in one place. */
export interface CameraSetting {
  exposure: number;
  /** Gain per channel, luminance-neutral. */
  balance: [number, number, number];
}

/** Outdoors: medium-toned surfaces under sun and sky, but never so long that the sky itself burns out. */
export function outdoorExposure(sun: SunState): number {
  const ground = 0.27 * (sun.skyLevel + (sun.irradiance * Math.max(0.15, sun.direction[1])) / Math.PI);
  return Math.min(exposureFor(ground), SKY_KEY / sun.skyLevel);
}

const luminance = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * Meters a room from pixels of its surroundings (RGBA floats). A trimmed log average: windows and
 * sun patches are bright but must not make the photographer close the shutter.
 */
export function meterRoom(pixels: Float32Array): CameraSetting {
  const samples: { l: number; i: number }[] = [];
  for (let i = 0; i < pixels.length; i += 4) {
    const l = luminance(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (Number.isFinite(l)) samples.push({ l: Math.max(l, 1e-4), i });
  }
  if (!samples.length) return { exposure: 1, balance: [1, 1, 1] };
  samples.sort((a, b) => a.l - b.l);
  const kept = samples.slice(Math.floor(samples.length * 0.15), Math.ceil(samples.length * 0.9));
  const log = kept.reduce((s, k) => s + Math.log(k.l), 0) / kept.length;
  // The colour of the light shows on pale surfaces, which are the bright ones: a green or clay wall is no colour cast.
  const pale = kept.slice(Math.floor(kept.length * 0.6));
  const rgb = [0, 1, 2].map((c) => pale.reduce((s, k) => s + pixels[k.i + c], 1e-6));
  const gain = rgb.map((v) => (luminance(rgb[0], rgb[1], rgb[2]) / v) ** WHITE_BALANCE);
  const norm = luminance(rgb[0], rgb[1], rgb[2]) / luminance(rgb[0] * gain[0], rgb[1] * gain[1], rgb[2] * gain[2]);
  const clamp = (g: number) => Math.max(0.6, Math.min(1.8, g * norm));
  return { exposure: exposureFor(Math.exp(log)), balance: gain.map(clamp) as [number, number, number] };
}

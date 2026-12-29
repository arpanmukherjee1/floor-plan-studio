/**
 * Where the sun is and what colour it and the sky have, from the site's clock, compass and sky preset.
 * Pure maths (no three.js). Light units: full daylight sky = 1 (radiance of an average sky patch);
 * the sun is the irradiance it adds on a surface facing it, in the same units.
 */
import type { SkyPreset } from '../../types/model';

const RAD = Math.PI / 180;
const LATITUDE = 40;
const DECLINATION = 15; // late spring / late summer: long days, sun reaches into rooms
const SUN_AT_NOON = 9;
const MOON = { elevation: 38, azimuth: 215, irradiance: 0.05, color: [0.62, 0.76, 1] as Rgb };

export type Rgb = [number, number, number];
export interface SunState {
  /** Unit vector from the ground towards the sun (or moon), world space. */
  direction: Rgb;
  elevation: number; // degrees
  irradiance: number;
  color: Rgb; // brightest channel = 1
  /** Average sky radiance. */
  skyLevel: number;
  skyTint: Rgb;
  night: boolean;
}

/** Solar elevation and azimuth (clockwise from north) in degrees. */
export function solarAngles(hour: number): { elevation: number; azimuth: number } {
  const h = (hour - 12) * 15 * RAD;
  const lat = LATITUDE * RAD;
  const dec = DECLINATION * RAD;
  const sinEl = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(h);
  const el = Math.asin(sinEl);
  const cosAz = (Math.sin(dec) - sinEl * Math.sin(lat)) / (Math.cos(el) * Math.cos(lat));
  const az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
  return { elevation: el / RAD, azimuth: (h > 0 ? 2 * Math.PI - az : az) / RAD };
}

/** World direction for a compass bearing. North is plan -Y (world -Z) turned clockwise by northDeg. */
export function toWorld(elevation: number, azimuth: number, northDeg: number): Rgb {
  const a = (azimuth + northDeg) * RAD;
  const c = Math.cos(elevation * RAD);
  return [Math.sin(a) * c, Math.sin(elevation * RAD), -Math.cos(a) * c];
}

const smooth = (x: number, a: number, b: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function sunState(hour: number, northDeg: number, sky: SkyPreset): SunState {
  const sun = solarAngles(hour);
  // A sunset sky with a high sun would contradict itself: keep the sun low.
  const elevation = sky === 'sunset' ? Math.max(4, Math.min(sun.elevation, 9)) : sun.elevation;
  if (sky === 'night' || elevation < -6) {
    return {
      direction: toWorld(MOON.elevation, MOON.azimuth, northDeg),
      elevation: MOON.elevation,
      irradiance: MOON.irradiance,
      color: MOON.color,
      skyLevel: 0.012,
      skyTint: [0.32, 0.5, 1],
      night: true,
    };
  }
  const airMass = 1 / (Math.sin(Math.max(elevation, 0.5) * RAD) + 0.15 * (Math.max(elevation, 0.5) + 3.885) ** -1.253);
  const through = [0.06, 0.12, 0.24].map((k) => Math.exp(-k * airMass)) as Rgb;
  const top = through[0];
  const twilight = smooth(elevation, -6, 14);
  const warm = 1 - smooth(elevation, 0, 16);
  return {
    direction: toWorld(Math.max(elevation, 1), sun.azimuth, northDeg),
    elevation,
    irradiance: SUN_AT_NOON * (top / 0.94) * smooth(elevation, -1, 8),
    color: through.map((t) => t / top) as Rgb,
    skyLevel: 0.03 + 0.97 * twilight,
    skyTint: [1, 1 - 0.1 * warm, 1 - 0.18 * warm],
    night: false,
  };
}

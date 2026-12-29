import { BUILTIN_MATERIALS, DEFAULT_FLOOR_MATERIAL_ID } from '../../catalog/materials';
import type { Id, MaterialDef } from '../../types/model';

/** Average scanned colours and the project materials closest to them. */

export type Rgb = [number, number, number];

/** Middle value per channel; shrugs off furniture, sockets and glare. */
export function medianColor(color: Uint8Array | undefined, members: number[]): Rgb | undefined {
  if (!color || members.length < 40) return undefined;
  return [0, 1, 2].map((c) => {
    const v = members.map((i) => color[i * 3 + c]).sort((a, b) => a - b);
    return v[v.length >> 1];
  }) as Rgb;
}

/**
 * Room light tints and darkens every photo. Ceilings are nearly always white, so the correction that makes the
 * ceiling white is applied to the rest, within reason.
 */
export function whiteBalance(ceiling: Rgb | undefined): (c: Rgb) => Rgb {
  const gain = ceiling ? ceiling.map((v) => Math.min(1.5, Math.max(0.8, 240 / Math.max(1, v)))) : [1, 1, 1];
  return (c) => c.map((v, k) => Math.min(255, v * gain[k])) as Rgb;
}

export const toHex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const FLOORS = BUILTIN_MATERIALS.filter((m) =>
  ['mat.wood.oak', 'mat.wood.herringbone', 'mat.wood.rustic', 'mat.tile.slate', 'mat.tile.terrazzo', 'mat.tile.marble', 'mat.stone.concrete', 'mat.stone.microcement', 'mat.stone.slate'].includes(m.id),
);
const PAINTS = BUILTIN_MATERIALS.filter((m) => m.category === 'paint');

export const closestFloor = (c: Rgb | undefined): Id => (c ? closest(c, FLOORS) : DEFAULT_FLOOR_MATERIAL_ID);
export const closestPaint = (c: Rgb | undefined): Id | undefined => (c ? closest(c, PAINTS) : undefined);

/** Same paint under different light: close in hue, moderately different in brightness. */
export function isSamePaint(a: Rgb, b: Rgb): boolean {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[1] - q[1], p[2] - q[2]) < 7 && Math.abs(p[0] - q[0]) < 20;
}

function closest(c: Rgb, options: MaterialDef[]): Id {
  const target = lab(c);
  let best = options[0];
  let least = Infinity;
  for (const m of options) {
    const o = lab(fromHex(m.flatColor));
    // hue matters more than brightness, which depends on the lamp
    const d = 0.5 * (target[0] - o[0]) ** 2 + (target[1] - o[1]) ** 2 + (target[2] - o[2]) ** 2;
    if (d < least) {
      least = d;
      best = m;
    }
  }
  return best.id;
}

const fromHex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;

/** CIE Lab, D65. */
function lab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

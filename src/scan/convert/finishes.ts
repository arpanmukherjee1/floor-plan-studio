import { BUILTIN_MATERIALS, DEFAULT_FLOOR_MATERIAL_ID } from '../../catalog/materials';
import { getCatalogItem } from '../../catalog/registry';
import { newId } from '../../lib/id';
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
  ['mat.wood.oak', 'mat.wood.herringbone', 'mat.wood.rustic', 'mat.tile.slate', 'mat.tile.terrazzo', 'mat.tile.marble', 'mat.tile.terracotta', 'mat.stone.concrete', 'mat.stone.microcement', 'mat.stone.slate'].includes(m.id),
);
const PAINTS = BUILTIN_MATERIALS.filter((m) => m.category === 'paint');

export const closestFloor = (c: Rgb | undefined): Id => (c ? closest(c, FLOORS) : DEFAULT_FLOOR_MATERIAL_ID);

/** Wall paints of one scan: the palette's where one is close, otherwise a new paint in the colour of the photos. */
export class ScanPaints {
  readonly made: MaterialDef[] = [];

  match(c: Rgb | undefined): Id | undefined {
    if (!c) return undefined;
    const id = closest(c, [...PAINTS, ...this.made]);
    const def = [...PAINTS, ...this.made].find((m) => m.id === id)!;
    if (isClose(c, def)) return id;
    const plain = PAINTS[0];
    const color = toHex(c);
    const paint = { ...plain, id: newId(), name: `Scanned paint${this.made.length ? ` ${this.made.length + 1}` : ''}`, flatColor: color, pbr: { ...plain.pbr!, baseColor: color } };
    this.made.push(paint);
    return paint.id;
  }
}

const FABRICS = BUILTIN_MATERIALS.filter((m) => m.category === 'fabric');
const LACQUERS = BUILTIN_MATERIALS.filter((m) => m.id.startsWith('mat.lacquer.'));
const VENEERS = BUILTIN_MATERIALS.filter((m) => ['mat.wood.oakveneer', 'mat.wood.walnut', 'mat.wood.maple', 'mat.wood.black'].includes(m.id));

/** Finish for a piece of furniture in the colour it was scanned in: upholstery stays fabric, cabinets are wood or lacquer. */
export function closestFinish(itemId: Id, c: Rgb | undefined): Record<string, Id> | undefined {
  const { body, legs } = getCatalogItem(itemId)?.defaultMaterials ?? {};
  if (!c || !body || itemId.startsWith('bed')) return undefined; // what shows of a bed is its bedding
  const options = FABRICS.some((m) => m.id === body) ? FABRICS : [...VENEERS, ...LACQUERS].some((m) => m.id === body) ? [...VENEERS, ...LACQUERS] : null;
  if (!options) return undefined;
  // Tops catch more light than the ceiling that sets white, so oak can read as maple: near enough stays the usual finish.
  const usual = options.find((m) => m.id === body);
  const id = usual && isClose(c, usual) ? usual.id : closest(c, options);
  return { body: id, ...(legs === body && { legs: id }) };
}

/** Same paint under different light: close in hue, moderately different in brightness. */
export function isSamePaint(a: Rgb, b: Rgb): boolean {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[1] - q[1], p[2] - q[2]) < 7 && Math.abs(p[0] - q[0]) < 20;
}

const isClose = (c: Rgb, m: MaterialDef): boolean => Math.sqrt(difference(lab(c), lab(fromHex(m.flatColor)))) < 9;

function closest(c: Rgb, options: MaterialDef[]): Id {
  const target = lab(c);
  let best = options[0];
  let least = Infinity;
  for (const m of options) {
    const d = difference(target, lab(fromHex(m.flatColor)));
    if (d < least) {
      least = d;
      best = m;
    }
  }
  return best.id;
}

/** Squared; hue matters more than brightness, which depends on the lamp. */
const difference = (a: Rgb, b: Rgb): number => 0.5 * (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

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

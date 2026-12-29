import { findMaterial } from '../catalog/materials';
import type { Fixture } from '../catalog/defs/types';
import type { CustomObject, CustomPart, Id, MaterialDef } from '../types/model';

/**
 * Light from glowing parts. A part shines when its material has a glow; strength and colour come from there,
 * so recolouring one placed lamp also changes its light. Pure, no three.js.
 */

/** Candela per unit of glow and m² of surface: a small bulb in a lit shade lands at a table lamp's 4 cd. */
const CANDELA = 22;
const MAX_CANDELA = 40;
/** Less than this is a glow, not a lamp. */
const MIN_CANDELA = 0.5;

/** Surface of the ellipsoid in the part's box, roughly. */
const areaOf = ({ size: { x, y, z } }: CustomPart) => 1.05 * (x * y + y * z + z * x);

/** One light for the whole object, in the middle of its glowing parts, or null. Object-local. */
export function objectLight(object: CustomObject, materials: MaterialDef[], overrides?: Record<string, Id>): Fixture | null {
  let power = 0;
  const pos = [0, 0, 0], colour = [0, 0, 0];
  for (const p of object.parts) {
    const pbr = p.hidden ? undefined : findMaterial(materials, overrides?.[p.id] ?? p.materialId)?.pbr;
    if (!pbr?.emissive || !pbr.emissiveIntensity) continue;
    const rgb = [1, 3, 5].map((i) => parseInt(pbr.emissive!.slice(i, i + 2), 16));
    if (!Math.max(...rgb)) continue;
    const cd = pbr.emissiveIntensity * areaOf(p) * CANDELA;
    power += cd;
    [p.position.x, p.position.y, p.position.z].forEach((v, i) => (pos[i] += v * cd));
    rgb.forEach((v, i) => (colour[i] += v * cd));
  }
  if (power < MIN_CANDELA) return null;
  const intensity = Math.min(MAX_CANDELA, power);
  return {
    pos: pos.map((v) => v / power) as Fixture['pos'],
    color: `#${colour.map((v) => Math.round(v / power).toString(16).padStart(2, '0')).join('')}`,
    intensity,
    distance: Math.min(10, 3 + 1.4 * Math.sqrt(intensity)),
  };
}

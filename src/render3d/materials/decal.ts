import type { Material } from 'three';
import type { MaterialDef, Quality } from '../../types/model';
import { getMaterial } from './materialFactory';

/** Paint on a floor or road: lies in the surface it is on, so it is pulled towards the viewer to win over it. */

const cache = new Map<string, Material>();

const paint = (color: string): MaterialDef => ({
  id: `paint.${color}`, name: 'Surface marking', kind: 'pbr', category: 'other', flatColor: color,
  pbr: { baseColor: color, roughness: 0.85, metalness: 0, textureSet: 'brushed_concrete', tileSize: 2, tint: true, normalScale: 0.4 },
});

export function decalMaterial(color: string, quality: Quality): Material {
  const key = `${quality}|${color}`;
  let m = cache.get(key);
  if (!m) {
    m = getMaterial(paint(color), quality).clone();
    Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -10 });
    cache.set(key, m);
  }
  return m;
}

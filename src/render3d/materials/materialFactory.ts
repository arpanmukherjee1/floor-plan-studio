import {
  CustomBlending,
  DoubleSide,
  LinearSRGBColorSpace,
  MathUtils,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MirroredRepeatWrapping,
  OneFactor,
  OneMinusSrcAlphaFactor,
  SRGBColorSpace,
  Vector2,
  type Material,
  type Texture,
} from 'three';
import type { MaterialDef, Quality } from '../../types/model';
import { detailTexture, refTexture, setTexture } from './textureLibrary';

/**
 * MaterialDef -> shared three material. THE place where surfaces get their look; the walkthrough,
 * path tracer, Object Studio, thumbnails and GLB export all go through it.
 *
 * Convention: geometry UVs are in METERS (see uv.ts). `tileSize` turns meters into repeats here.
 * Returned materials are shared and cached: never mutate or dispose them; clone first.
 */

const cache = new Map<string, Material>();
/** The scans are lit so evenly that their weave vanishes two steps away. */
const WEAVE_CONTRAST = 2.2;
const FALLBACK: MaterialDef = { id: 'fallback', name: 'Fallback', kind: 'flat', flatColor: '#c8ccd2' };

/**
 * Same image and GPU source, own transform. Clones made before the image loads are kept in step.
 * `own` pictures come in any shape: `tile` is then the width, and the height follows from the picture.
 */
function placed(base: Texture, tile: number, rotationDeg: number, own: boolean, mirror: boolean): Texture {
  const t = base.clone();
  if (!base.image) t.version = 0; // clone() flags an upload even when there is nothing to upload yet
  t.repeat.setScalar(1 / tile);
  t.rotation = MathUtils.degToRad(rotationDeg);
  if (mirror) t.wrapS = t.wrapT = MirroredRepeatWrapping;
  followers.push({ base, t, own, version: -1 });
  sync();
  return t;
}
const followers: { base: Texture; t: Texture; own: boolean; version: number }[] = [];

/** Copy freshly loaded images onto placed clones. Cheap; called when images land. */
export function sync(): void {
  for (const f of followers) {
    if (f.version === f.base.version) continue;
    f.version = f.base.version;
    if (!f.base.image) continue;
    f.t.dispose();
    f.t.source = f.base.source;
    const { width, height } = f.base.image as { width: number; height: number };
    if (f.own) f.t.repeat.y = (f.t.repeat.x * width) / height;
    f.t.needsUpdate = true;
  }
}

export function getMaterial(def: MaterialDef | undefined, quality: Quality, double = false): Material {
  const d = def ?? FALLBACK;
  const key = `${quality}|${double}|${d.flatColor}|${d.opacity}|${d.transparent}|${JSON.stringify(d.pbr ?? null)}`;
  let mat = cache.get(key);
  if (!mat) {
    mat = quality === 'flat' ? flat(d) : realistic(d);
    mat.name = d.name;
    if (double) mat.side = DoubleSide;
    mat.shadowSide = DoubleSide; // thin walls and ledges must not let sunlight through their joints
    cache.set(key, mat);
  }
  return mat;
}

function flat(d: MaterialDef): Material {
  return new MeshLambertMaterial({ color: d.flatColor, transparent: !!d.transparent, opacity: d.opacity ?? 1 });
}

function realistic(d: MaterialDef): Material {
  const p = d.pbr ?? { baseColor: d.flatColor, roughness: 0.8, metalness: 0 };
  const m = new MeshPhysicalMaterial({
    color: p.baseColor,
    roughness: p.roughness,
    metalness: p.metalness,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: 0.15,
    emissive: p.emissive ?? '#000000',
    emissiveIntensity: p.emissiveIntensity ?? 0,
  });
  if (p.sheen) {
    m.sheen = p.sheen;
    m.sheenRoughness = 0.5;
    m.sheenColor.set(p.baseColor).lerp(m.sheenColor.clone().set('#ffffff'), 0.5);
  }
  if (d.transparent) {
    // Alpha glass, not `transmission`: that needs an extra scene pass per frame.
    // The path tracer swaps in real refraction from userData.transmission.
    m.transparent = true;
    m.opacity = d.opacity ?? 0.3;
    m.depthWrite = false;
    m.userData.transmission = p.transmission ?? 1;
    m.userData.glassColor = p.baseColor;
    if (m.userData.transmission === 1) {
      // A clear pane has no body colour, which would veil the view like mist: it dims what is behind it
      // and adds full-strength reflections. Below 1 (water) the body colour shows.
      m.color.multiplyScalar(m.opacity ** 2);
      Object.assign(m, { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    }
  }

  const tile = p.tileSize ?? 1;
  const rot = p.textureRotation ?? 0;
  const set = p.textureSet;
  const at = (t: Texture, own = false) => placed(t, tile, rot, own, !!p.mirrorRepeat);
  if (p.map) m.map = at(refTexture(p.map, SRGBColorSpace), true);
  // Paint is an even colour: it takes relief from the scan, not the scan's stains.
  else if (set && d.category !== 'paint') m.map = at(p.tint ? detailTexture(set, d.category === 'fabric' ? WEAVE_CONTRAST : 1) : setTexture(set, 'diff'));
  if (p.emissive && m.map) m.emissiveMap = m.map; // light through the cloth of a lampshade
  if (m.map && !p.tint) m.color.set('#ffffff');
  if (p.normalMap) m.normalMap = at(refTexture(p.normalMap, LinearSRGBColorSpace), true);
  else if (set) m.normalMap = at(setTexture(set, 'nor'));
  if (m.normalMap) m.normalScale = new Vector2().setScalar(p.normalScale ?? 1);
  if (p.roughnessMap) m.roughnessMap = at(refTexture(p.roughnessMap, LinearSRGBColorSpace), true);
  else if (set) m.roughnessMap = at(setTexture(set, 'rough'));
  // The map holds the variation; the slider shifts it. 0.65 or above leaves the scan as captured.
  if (m.roughnessMap) m.roughness = Math.min(1, p.roughness * 1.5);
  return m;
}

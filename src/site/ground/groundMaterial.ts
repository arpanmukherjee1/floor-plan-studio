import type { MeshPhysicalMaterial, Material } from 'three';
import type { MaterialDef, Quality } from '../../types/model';
import { getMaterial } from '../../render3d/materials';
import { lawnTexture } from './lawnTexture';

/**
 * Ground variants of the shared materials for surfaces far bigger than their texture.
 * Two differently turned and scaled samples are blended by noise, brightness and hue drift over
 * tens of metres, and the far edge melts into the sky's own horizon colour.
 * The path tracer ignores the shader patch and sees the plain material.
 */

export const isGrass = (def?: MaterialDef): boolean => def?.pbr?.textureSet === 'leafy_grass';

/** Textures without a laid pattern; only these can be blended with a turned copy of themselves. */
const LOOSE = /grass|gravel|asphalt|concrete_floor|brushed_concrete/;

const cache = new WeakMap<Material, Material>();

export function groundMaterial(def: MaterialDef | undefined, quality: Quality): Material {
  const base = getMaterial(def, quality);
  if (quality === 'flat') return base;
  const hit = cache.get(base);
  if (hit) return hit;
  const m = (base as MeshPhysicalMaterial).clone();
  const grass = isGrass(def);
  const loose = LOOSE.test(def?.pbr?.textureSet ?? '');
  if (grass) {
    m.map = lawnTexture();
    m.roughness = 1;
    m.roughnessMap = null;
    m.specularIntensity = 0.25;
  }
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSite;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSite = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}`)
      .replace('#include <map_fragment>', mapFragment(grass, loose))
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${HORIZON}`);
  };
  m.customProgramCacheKey = () => `site-ground-${grass}-${loose}`;
  cache.set(base, m);
  return m;
}

const NOISE = /* glsl */ `
varying vec3 vSite;
float siteHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float siteNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(siteHash(i), siteHash(i + vec2(1, 0)), f.x), mix(siteHash(i + vec2(0, 1)), siteHash(i + vec2(1, 1)), f.x), f.y);
}
float siteFbm(vec2 p) { return siteNoise(p) * 0.55 + siteNoise(p * 2.7 + 7.1) * 0.3 + siteNoise(p * 6.3 + 3.3) * 0.15; }
`;

const mapFragment = (grass: boolean, loose: boolean) => /* glsl */ `
#ifdef USE_MAP
  vec4 siteMap = texture2D(map, vMapUv);
  ${loose ? `vec2 uvB = mat2(0.788, 0.616, -0.616, 0.788) * vMapUv * 0.73 + vec2(0.37, 0.61);
  siteMap = mix(siteMap, texture2D(map, uvB), smoothstep(0.4, 0.6, siteFbm(vSite.xz * 0.55)));` : ''}
  diffuseColor *= siteMap;
#endif
  float siteWide = siteFbm(vSite.xz * 0.045 + 11.0);
  float siteMid = siteFbm(vSite.xz * 0.28 + 31.0);
  diffuseColor.rgb *= mix(${grass ? '0.84, 1.16' : '0.9, 1.1'}, siteWide * 0.6 + siteMid * 0.4);
  ${grass ? 'diffuseColor.rgb *= mix(vec3(0.96, 1.01, 0.94), vec3(1.08, 1.0, 0.88), smoothstep(0.35, 0.75, siteMid));' : ''}
`;

const HORIZON = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  vec3 siteRay = vSite - cameraPosition;
  float siteFar = smoothstep(70.0, 230.0, length(siteRay.xz));
  if (siteFar > 0.0) {
    vec3 siteHaze = textureLod(envMap, envMapRotation * normalize(vec3(siteRay.x, length(siteRay.xz) * 0.04, siteRay.z)), roughnessToMip(0.25)).rgb;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, siteHaze * envMapIntensity, siteFar);
  }
#endif
`;

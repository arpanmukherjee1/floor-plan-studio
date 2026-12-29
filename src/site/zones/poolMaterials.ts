import type { Material, MeshPhysicalMaterial } from 'three';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';
import type { MaterialDef, Quality } from '../../types/model';
import { rippleNormals } from './ripples';

/** Looks of a pool: the water's skin and what is under it. The path tracer sees them without the shader patches. */

let water: MeshPhysicalMaterial | null = null;

export function waterMaterial(quality: Quality): Material {
  const base = getMaterial(findMaterial([], 'mat.water.pool'), quality);
  if (quality === 'flat') return base;
  if (!water) {
    water = base.clone() as MeshPhysicalMaterial;
    water.normalMap = rippleNormals();
    water.normalScale.setScalar(0.16);
    water.roughness = 0.03;
    water.opacity = 0.22;
    water.color.set('#0e7f93');
    // seen flat, water mirrors the sky; seen from above, it is clear
    water.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        '#include <opaque_fragment>\ngl_FragColor.a = mix(gl_FragColor.a, 1.0, pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0));',
      );
    };
    water.customProgramCacheKey = () => 'site-water';
  }
  return water;
}

/** Moves the ripples; called while the view is being drawn. */
export function driftWater(seconds: number): void {
  water?.normalMap?.offset.set(seconds * 0.012, seconds * 0.008);
}

const under = new Map<Material, Material>();

/** Pool tiles below the water line: tinted by the water, darker with depth, with a net of refracted sunlight. */
export function underwaterMaterial(def: MaterialDef | undefined, quality: Quality, lit: boolean): Material {
  const pbr = def?.pbr ?? { baseColor: '#ffffff', roughness: 0.3, metalness: 0 };
  const base = getMaterial(
    { ...def!, flatColor: '#79c8d2', pbr: { ...pbr, tint: true, baseColor: '#a3cfd1', emissive: '#2fb4c6', emissiveIntensity: lit ? 0.045 : 0 } },
    quality,
  );
  if (quality === 'flat') return base;
  let m = under.get(base);
  if (!m) {
    m = base.clone();
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPool;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${CAUSTICS}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= exp(vec3(0.42, 0.1, 0.07) * min(vPool.y + 0.1, 0.0)) * (0.86 + 0.7 * caustics(vPool.xz + vPool.y * 0.6));');
    };
    m.customProgramCacheKey = () => 'site-underwater';
    under.set(base, m);
  }
  return m;
}

/** Bright net of lines, 0..1, that repeats every 1.7 m. */
const CAUSTICS = /* glsl */ `
varying vec3 vPool;
float caustics(vec2 at) {
  vec2 p = mod(at / 1.7 * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = 3.1 * (1.0 - 3.5 / float(n + 1));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005)));
  }
  return clamp(pow(abs(1.17 - pow(c / 4.0, 1.4)), 8.0), 0.0, 1.0);
}
`;

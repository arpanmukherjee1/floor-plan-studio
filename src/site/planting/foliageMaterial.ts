import { DoubleSide, type Material, type MeshPhysicalMaterial } from 'three';
import type { Quality } from '../../types/model';
import { findMaterial } from '../../catalog/materials';
import { getMaterial } from '../../render3d/materials';

/** Matte, two-sided material for leaves and grass; colours come from vertices and instances. */

/** Skylight that filters through the leaves, so shaded sides stay green instead of going black. */
const GLOW = /* glsl */ `
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
  reflectedLight.indirectDiffuse += 0.4 * material.diffuseColor * RECIPROCAL_PI * getIBLIrradiance((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
#endif
`;

const cache = new Map<Quality, Material>();

export function foliageMaterial(quality: Quality): Material {
  const hit = cache.get(quality);
  if (hit) return hit;
  const m = getMaterial(findMaterial([], 'mat.plant.green'), quality).clone() as MeshPhysicalMaterial;
  m.color.set('#ffffff');
  m.vertexColors = true;
  m.side = DoubleSide;
  m.userData.translucent = true; // for the photo renderer
  if (quality === 'realistic') {
    m.roughness = 0.85;
    m.specularIntensity = 0; // normals often point away from the eye, where gloss would turn leaves white
    // Leaf normals describe the whole plant, not the leaf, so the back must not flip them:
    // flipped backs would show as black specks.
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);\nnonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${GLOW}`);
    };
    m.customProgramCacheKey = () => 'site-foliage';
  }
  cache.set(quality, m);
  return m;
}

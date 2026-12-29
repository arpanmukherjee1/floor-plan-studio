import { useMemo } from 'react';
import { ShaderChunk, ShadowMaterial } from 'three';

/** Invisible floor (or the wall `behind` at this depth) that shows only shadows, so the backdrop has no horizon. */
export function ShadowFloor({ opacity, behind }: { opacity: number; behind?: number }) {
  const material = useMemo(() => {
    const m = new ShadowMaterial({ opacity });
    // three darkens fully wherever ANY light is blocked; averaging the lights gives a real penumbra
    const averaged = ShaderChunk.shadowmask_pars_fragment
      .replace('float shadow = 1.0;', 'float shadow = 0.0;')
      .replaceAll('shadow *= receiveShadow', 'shadow += receiveShadow')
      .replace('return shadow;', 'return shadow / float( max( 1, NUM_DIR_LIGHT_SHADOWS ) );');
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmask_pars_fragment>', averaged);
    };
    return m;
  }, [opacity]);
  return (
    <mesh rotation-x={behind === undefined ? -Math.PI / 2 : 0} position={behind === undefined ? [0, -0.001, 0] : [0, 0, behind - 0.001]} receiveShadow material={material} userData={{ helper: true }}>
      <planeGeometry args={[30, 30]} />
    </mesh>
  );
}

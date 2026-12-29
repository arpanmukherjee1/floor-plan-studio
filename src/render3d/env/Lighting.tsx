import { Environment, Lightformer } from '@react-three/drei';
import type { Quality } from '../../types/model';

/**
 * Lighting presets.
 *
 * realistic: image-based lighting (IBL) via a *procedural* environment — built from
 *   Lightformers, so it needs no external HDR fetch (keeps the app local-first and works
 *   under headless SwiftShader). The env map gives soft ambient fill + real reflections on
 *   metal/glass/stone, which is what makes meshStandardMaterial stop looking flat. On top of
 *   it sits a warm key "sun" with shadows, plus a small ambient/hemisphere floor.
 * flat: bright and cheap, no shadows or IBL.
 */
export function Lighting({ quality }: { quality: Quality }) {
  if (quality === 'flat') {
    return (
      <>
        <ambientLight intensity={1.1} />
        <directionalLight position={[6, 12, 4]} intensity={0.45} />
      </>
    );
  }

  return (
    <>
      {/* Procedural studio environment: rendered once to a cube map for IBL. */}
      <Environment resolution={256} frames={1} background={false}>
        {/* bright sky panel overhead */}
        <Lightformer
          form="rect"
          intensity={0.9}
          color="#cfe3ff"
          position={[0, 14, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[50, 50, 1]}
        />
        {/* warm key, sun side */}
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#fff1d6"
          position={[14, 9, 8]}
          rotation={[0, -Math.PI / 3, 0]}
          scale={[24, 18, 1]}
        />
        {/* cool fill, opposite side */}
        <Lightformer
          form="rect"
          intensity={0.6}
          color="#bcd2f0"
          position={[-14, 7, -8]}
          rotation={[0, Math.PI / 3, 0]}
          scale={[24, 18, 1]}
        />
        {/* soft ground bounce */}
        <Lightformer
          form="rect"
          intensity={0.35}
          color="#b7ad9c"
          position={[0, -6, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          scale={[50, 50, 1]}
        />
      </Environment>

      {/* Small constant floor so deep interiors never crush to black. */}
      <ambientLight intensity={0.22} />
      <hemisphereLight args={['#dce8ff', '#b7ad9c', 0.35]} />

      {/* Warm key "sun" with shadows. */}
      <directionalLight
        position={[16, 22, 12]}
        intensity={2.4}
        color="#fff0d6"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-25}
        shadow-camera-right={25}
        shadow-camera-top={25}
        shadow-camera-bottom={-25}
        shadow-camera-near={0.5}
        shadow-camera-far={70}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
    </>
  );
}

import { useMemo } from 'react';
import { Environment, Grid, Lightformer } from '@react-three/drei';
import { EffectComposer, N8AO, SMAA, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { assetUrl } from '../../render3d/materials';
import type { CustomObject } from '../../types/model';
import { partsExtents } from '../bounds';
import { ShadowFloor } from './ShadowFloor';

/**
 * One big soft key and a wide overhead panel, each sampled by a few lights: the overlapping shadows
 * make a penumbra and darken the floor under the object. Position in units of the object's reach.
 */
const SOFTBOXES: { at: [number, number, number]; power: number }[] = [
  { at: [-1.0, 2.5, 1.35], power: 0.39 },
  { at: [-0.55, 2.6, 1.5], power: 0.33 },
  { at: [-1.4, 2.35, 1.45], power: 0.33 },
  { at: [-0.85, 2.6, 0.85], power: 0.33 },
  { at: [-1.05, 2.35, 1.85], power: 0.33 },
  { at: [0.55, 2.7, 0.75], power: 0.22 },
  { at: [-0.35, 2.8, -0.5], power: 0.22 },
  { at: [0.05, 2.8, 0.25], power: 0.27 },
];

/** Photo-studio light: large overhead softbox, side strips for reflections, seamless floor. */
export function StudioLighting({ object, dark, grid }: { object: CustomObject; dark: boolean; grid: boolean }) {
  // size of the shadow frustum follows the object, so small things get sharp enough shadows
  const { reach, back } = useMemo(() => {
    const { min, max } = partsExtents(object.parts.filter((p) => !p.hidden));
    return { reach: Math.max(0.35, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.75), back: min[2] };
  }, [object.parts]);
  const r = Math.ceil(reach * 4) / 4; // steps, so dragging doesn't rebuild the light every frame
  const backdrop = dark ? '#58595c' : '#e4e2de';
  return (
    <>
      <color attach="background" args={[backdrop]} />
      <Environment resolution={256} files={assetUrl('hdri/suburban_garden_1k.hdr')} environmentIntensity={0.7}>
        {/* a grey tent hides most of the garden; what is left gives reflections some life */}
        <mesh scale={60}>
          <sphereGeometry args={[1, 32, 16]} />
          <meshBasicMaterial color="#a5a3a0" side={1} transparent opacity={0.82} />
        </mesh>
        <Lightformer form="rect" intensity={8} color="#fffaf2" position={[0, 9, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[9, 9, 1]} />
        <Lightformer form="rect" intensity={8} color="#fff3e2" position={[-9, 4, 5]} target={[0, 0, 0]} scale={[4, 9, 1]} />
        <Lightformer form="rect" intensity={5} color="#e6efff" position={[9, 3, 2]} target={[0, 0, 0]} scale={[2, 9, 1]} />
        <Lightformer form="rect" intensity={3} color="#ffffff" position={[3, 3, -10]} target={[0, 0, 0]} scale={[8, 3, 1]} />
      </Environment>
      {SOFTBOXES.map(({ at, power }, i) => (
        <directionalLight
          key={`${i}|${r}`}
          position={[at[0] * r, at[1] * r, at[2] * r]}
          intensity={power}
          color="#fff3e3"
          castShadow
          shadow-mapSize={[512, 512]} // coarse on purpose: the blur spans more of the floor
          shadow-radius={11}
          shadow-bias={-0.0004}
          shadow-normalBias={0.008}
          shadow-camera-left={-r * 1.5}
          shadow-camera-right={r * 1.5}
          shadow-camera-top={r * 1.5}
          shadow-camera-bottom={-r * 1.5}
          shadow-camera-near={0.01}
          shadow-camera-far={r * 7}
        />
      ))}

      {object.mount !== 'ceiling' && <ShadowFloor opacity={dark ? 0.75 : 0.62} behind={object.mount === 'wall' ? back : undefined} />}
      {grid && (
        <Grid
          position={[0, 0.0012, 0]}
          args={[20, 20]}
          cellSize={0.1}
          sectionSize={1}
          cellThickness={0.5}
          sectionThickness={0.9}
          cellColor={dark ? '#696b6f' : '#d0cdc8'}
          sectionColor={dark ? '#8b8e94' : '#aba8a2'}
          fadeDistance={7}
          fadeStrength={2}
          infiniteGrid
          userData={{ helper: true }}
        />
      )}
    </>
  );
}

/** Ambient occlusion in the joints, then a neutral tone curve so finishes keep their colour. */
export function StudioEffects() {
  return (
    <EffectComposer multisampling={0}>
      <N8AO aoRadius={0.16} distanceFalloff={0.6} intensity={2.2} quality="medium" />
      <SMAA />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
    </EffectComposer>
  );
}

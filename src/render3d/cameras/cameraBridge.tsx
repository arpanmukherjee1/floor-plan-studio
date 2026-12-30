/** Imperative access to the live 3D camera for snapshots, tests, saved views and the photo renderer. */
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { Vector3, type PerspectiveCamera, type Scene } from 'three';
import { fpState } from '../fpState';

export type V3 = [number, number, number];

export const cameraBridge: {
  set: ((position: V3, target: V3) => void) | null;
  get: (() => { position: V3; target: V3 }) | null;
  /** The live three.js scene and camera, for the photo renderer. */
  live: { scene: Scene; camera: PerspectiveCamera } | null;
  /** Samples per pixel reached by the photo render, null when it isn't running. Set by render3d/photo. */
  photoSamples: number | null;
  /** False while textures, models or light probes are still being prepared. Set by render3d/lighting. */
  ready: boolean;
  /** A copy of the next picture the view draws. Set by render3d/lighting/FrameLoop. */
  capture: (() => Promise<HTMLCanvasElement>) | null;
} = { set: null, get: null, live: null, photoSamples: null, ready: false, capture: null };

type Orbit = { target?: Vector3; update?: () => void } | null;

export function CameraBridge() {
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const controls = useThree((s) => s.controls) as unknown as Orbit;
  useEffect(() => {
    cameraBridge.set = (p, t) => {
      camera.position.set(...p);
      camera.lookAt(...t);
      if (controls?.target) {
        controls.target.set(...t);
        controls.update?.();
      }
      [fpState.x, fpState.y, fpState.z] = p;
    };
    cameraBridge.get = () => {
      const target = controls?.target ?? camera.getWorldDirection(new Vector3()).multiplyScalar(3).add(camera.position);
      return { position: camera.position.toArray() as V3, target: target.toArray() as V3 };
    };
    if (import.meta.env.DEV) (window as never as { __gl: unknown }).__gl = gl;
    cameraBridge.live = { scene, camera: camera as PerspectiveCamera };
    return () => {
      cameraBridge.set = cameraBridge.get = cameraBridge.live = null;
    };
  }, [scene, camera, controls]);
  return null;
}

import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import { fpState } from '../fpState';

type V3 = [number, number, number];

/** Imperative access to the live 3D view for snapshots, tests, saved views and the photo renderer. */
export const cameraBridge: {
  set: ((position: V3, target: V3) => void) | null;
  /** Samples per pixel reached by the photo render, null when it isn't running. Set by render3d/photo. */
  photoSamples: number | null;
  /** False while textures, models or light probes are still being prepared. Set by Scene3D. */
  ready: boolean;
} = { set: null, photoSamples: null, ready: false };

export function CameraBridge() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target?: { set: (...v: V3) => void }; update?: () => void } | null;
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    cameraBridge.set = (p, t) => {
      camera.position.set(...p);
      camera.lookAt(...t);
      if (controls?.target) {
        controls.target.set(...t);
        controls.update?.();
      }
      [fpState.x, fpState.y, fpState.z] = p;
      invalidate();
    };
    return () => {
      cameraBridge.set = null;
    };
  }, [camera, controls, invalidate]);
  return null;
}

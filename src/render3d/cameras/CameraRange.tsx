import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera, Vector3 } from 'three';
import { siteScale } from '../../site/scale';
import { useViewStore } from '../../state/viewStore';

const FAR = 400; // m, round a house

/**
 * Depth range that fits the project, from a 3 m room to a 200 m site. Depth precision goes to waste close to the
 * camera, so the near plane moves out whenever nothing can be that near: far surfaces then stop flickering.
 */
export function CameraRange() {
  const walking = useViewStore((s) => s.threeD.cameraMode === 'firstPerson');
  const controls = useThree((s) => s.controls) as { target?: Vector3 } | null;
  useFrame(({ camera }) => {
    const c = camera as PerspectiveCamera;
    const far = FAR * siteScale.value;
    const distance = controls?.target ? c.position.distanceTo(controls.target) : 0;
    const wanted = walking ? (siteScale.value > 1 ? 0.12 : 0.05) : Math.min(1.5, Math.max(0.05, distance * 0.012));
    // in steps, so zooming doesn't touch the matrix every frame
    const near = 0.05 * 2 ** Math.floor(Math.log2(wanted / 0.05) + 1e-6);
    if (c.far === far && c.near === near) return;
    Object.assign(c, { near, far });
    c.updateProjectionMatrix();
  });
  return null;
}

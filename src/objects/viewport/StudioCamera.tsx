import { useEffect } from 'react';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { cameraBridge } from '../../render3d/cameras/cameraBridge';
import { onTextureLoaded, texturesReady } from '../../render3d/materials';
import { partsExtents } from '../bounds';
import { currentObject } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';

type Orbit = { target: { set: (x: number, y: number, z: number) => void }; update: () => void };

/** Orbit camera that frames the object when it opens (or on "Frame"), and answers scripts/snap.mjs. */
export function StudioCamera() {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as Orbit | null;
  const invalidate = useThree((s) => s.invalidate);
  const request = useStudioStore((s) => s.frameRequest);

  useEffect(() => {
    if (!controls) return;
    const look = (p: number[], t: number[]) => {
      camera.position.set(p[0], p[1], p[2]);
      controls.target.set(t[0], t[1], t[2]);
      controls.update();
      invalidate();
    };
    cameraBridge.set = look;
    const { min, max } = partsExtents(currentObject()?.parts.filter((p) => !p.hidden) ?? []);
    const size = Math.max(0.3, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
    const mid = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
    look([mid[0] + size * 1.1, mid[1] + size * 0.65, mid[2] + size * 1.6], mid);
    return () => void (cameraBridge.set = null);
  }, [camera, controls, invalidate, request]);

  // frames are drawn on demand, so ask for one whenever a texture lands
  useEffect(() => {
    let live = true;
    const settle = () => void texturesReady().then(() => live && (cameraBridge.ready = true));
    const t = setTimeout(settle, 300);
    const off = onTextureLoaded(() => invalidate());
    return () => {
      live = false;
      cameraBridge.ready = false;
      clearTimeout(t);
      off();
    };
  }, [invalidate]);

  return (
    <>
      <PerspectiveCamera makeDefault fov={32} near={0.02} far={60} position={[1.6, 1.1, 2.2]} />
      <OrbitControls makeDefault enableDamping={false} minDistance={0.08} maxDistance={12} maxPolarAngle={Math.PI * 0.62} />
    </>
  );
}

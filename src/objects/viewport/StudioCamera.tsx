import { useEffect, useRef } from 'react';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Vector3, type Camera } from 'three';
import { useProjectStore } from '../../state/projectStore';
import type { CustomObject } from '../../types/model';
import { cameraBridge } from '../../render3d/cameras/cameraBridge';
import { onTextureLoaded, texturesReady } from '../../render3d/materials';
import { partsExtents, type Extents } from '../bounds';
import { currentObject } from '../state/objectActions';
import { useStudioStore } from '../state/studioStore';

type Orbit = { target: { set: (x: number, y: number, z: number) => void }; update: () => void };

const visible = (o: CustomObject | undefined) => partsExtents(o?.parts.filter((p) => !p.hidden) ?? []);

/** Is the whole box in the picture? `edge` below 1 asks for a margin. */
function inView({ min, max }: Extents, camera: Camera, edge = 1): boolean {
  camera.updateMatrixWorld();
  return Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]).project(camera))
    .every((v) => Math.abs(v.x) < edge && Math.abs(v.y) < edge && v.z < 1);
}

/** Orbit camera that frames the object when it opens (or on "Frame"), and answers scripts/snap.mjs. */
export function StudioCamera({ object }: { object: CustomObject }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as Orbit | null;
  const invalidate = useThree((s) => s.invalidate);
  const request = useStudioStore((s) => s.frameRequest);
  const follow = useRef(true);

  useEffect(() => {
    if (!controls) return;
    const look = (p: number[], t: number[]) => {
      camera.position.set(p[0], p[1], p[2]);
      controls.target.set(t[0], t[1], t[2]);
      controls.update();
      invalidate();
    };
    cameraBridge.set = look;
    const { min, max } = visible(currentObject());
    const size = Math.max(0.3, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2])) * 0.84;
    const mid = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
    const up = currentObject()?.mount === 'ceiling' ? -0.2 : 0.65; // hanging things are seen from below
    follow.current = true;
    // step back until tall or wide things fit as well
    for (let k = 1; k < 3 && (k === 1 || !inView(visible(currentObject()), camera, 0.92)); k += 0.08)
      look([mid[0] + size * k * 1.1, mid[1] + size * k * up, mid[2] + size * k * 1.6], mid);
    return () => void (cameraBridge.set = null);
  }, [camera, controls, invalidate, request]);

  // Parts added or enlarged past the border move the camera back, unless the user zoomed in on a detail
  // (the object was already cut off after the last orbit) or is in the middle of a drag.
  const grouping = useProjectStore((s) => s.grouping);
  useEffect(() => {
    if (!grouping && follow.current && !inView(visible(object), camera)) useStudioStore.getState().frame();
  }, [object, grouping, camera]);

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
      <OrbitControls makeDefault enableDamping={false} minDistance={0.08} maxDistance={12} maxPolarAngle={Math.PI * 0.62} onEnd={() => (follow.current = inView(visible(currentObject()), camera))} />
    </>
  );
}

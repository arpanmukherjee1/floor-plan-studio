import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import type { Group } from 'three';
import { useFrame } from '@react-three/fiber';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import { cameraBridge } from '../cameras/cameraBridge';
import { whenIdle } from '../idleWork';
import { lightingState } from '../lighting/lightingStore';
import { Cutaway } from './Cutaway';
import { useEditStore } from './editStore';
import { EditTools } from './EditTools';
import { accelerateNext } from './pick';

/**
 * Wraps the pickable scene. Objects take part by carrying `userData.ref` ({type,id}) and, on walls and
 * rooms, `userData.surface`. Editing works in the live orbit view; walking and photo mode only look.
 */
export function EditLayer({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null);
  const { cameraMode, render, editing, showRoof, showAllFloors } = useViewStore((s) => s.threeD);
  const activeFloorId = useViewStore((s) => s.activeFloorId);
  const allFloors = useProjectStore((s) => s.doc.building.floors);
  const cutaway = useEditStore((s) => s.cutaway);
  const floors = useMemo(
    () => (showAllFloors ? allFloors : allFloors.filter((f) => f.id === activeFloorId)),
    [allFloors, showAllFloors, activeFloorId],
  );
  useReportFirstPicture();
  const orbiting = cameraMode === 'orbit' && render === 'live';
  useEffect(() => (orbiting && editing ? whenIdle(() => !!root.current && accelerateNext(root.current)) : undefined), [orbiting, editing]);
  return (
    <>
      <group ref={root}>{children}</group>
      {orbiting && cutaway && !showRoof && <Cutaway root={root} floors={floors} />}
      {orbiting && editing && <EditTools root={root} />}
    </>
  );
}

/** Surfaces are black until their textures reach the GPU; the 3D controls keep a veil up until then. Baked light fades in after. */
function useReportFirstPicture() {
  const waited = useRef(0);
  const shown = useRef(false);
  useFrame(() => {
    if (shown.current || !(cameraBridge.ready || lightingState.firstLight) || waited.current++ < 5) return;
    shown.current = true;
    useEditStore.getState().setSceneShown(true);
  });
  useEffect(() => () => useEditStore.getState().setSceneShown(false), []);
}

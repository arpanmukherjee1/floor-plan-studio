import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { useProjectStore } from '../../state/projectStore';
import { useViewStore } from '../../state/viewStore';
import type { Floor, ItemSource } from '../../types/model';
import { Items3D } from '../items/Items3D';
import { useEditStore } from './editStore';
import { ACCENT, WARNING } from './helperStyle';
import { BoxOutline, sameExtent } from './ItemHighlight';
import { measure, type Extent } from './sceneRefs';

const GHOST_ID = 'placement-ghost';

/** The item being placed, drawn by the normal item renderer at the origin of a group the pointer moves. */
export function PlacementGhost({ floor, source, group }: { floor: Floor; source: ItemSource; group: RefObject<Group | null> }) {
  const materials = useProjectStore((s) => s.doc.materials);
  const quality = useViewStore((s) => s.threeD.quality);
  const preview = useMemo<Floor>(
    () => ({
      ...floor,
      elevation: 0,
      walls: [],
      rooms: [],
      openings: [],
      notes: [],
      items: [{ id: GHOST_ID, source, transform: { position: { x: 0, y: 0, z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } }],
    }),
    [floor, source],
  );
  // models stream in, so keep looking until the size settles
  const model = useRef<Group>(null);
  const frames = useRef(0);
  const [extent, setExtent] = useState<Extent | null>(null);
  const blocked = useEditStore((s) => s.blocked);
  useFrame(() => {
    if (frames.current++ % 15 || !model.current) return;
    const next = measure(model.current);
    if (!sameExtent(next, extent)) setExtent(next);
  });
  useEffect(() => () => useEditStore.getState().setBlocked(false), []);
  return (
    <group ref={group} visible={false} userData={{ helper: true }}>
      <group ref={model}>
        <Items3D floor={preview} materials={materials} quality={quality} />
      </group>
      {extent && <BoxOutline extent={extent} color={blocked ? WARNING : ACCENT} strong />}
    </group>
  );
}

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Group, Mesh } from 'three';
import { useThree } from '@react-three/fiber';
import { faceAt, wallFaces } from '../../geometry/wallFinishes';
import { getFloor, useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import { registerDebug } from '../../testbridge/debugApi';
import type { Floor, ItemSource } from '../../types/model';
import { useEditStore, sameRef } from './editStore';
import { ItemHighlight } from './ItemHighlight';
import { PlacementGhost } from './PlacementGhost';
import { SurfaceHighlight } from './SurfaceHighlight';
import { useEditPointer, type Hover } from './useEditPointer';

/** Everything editing adds to the scene: highlights, the turning ring, the placement ghost and pointer handling. */
export function EditTools({ root }: { root: RefObject<Group | null> }) {
  const floor = getFloor(useProjectStore((s) => s.doc), useViewStore((s) => s.activeFloorId));
  const selection = useSelectionStore((s) => s.selection);
  const surface = useEditStore((s) => s.surface);
  const along = useEditStore((s) => s.along);
  const source = usePlacingSource();
  const [hover, setHover] = useState<Hover | null>(null);
  const ring = useRef<Mesh>(null);
  const ghost = useRef<Group>(null);

  useEditPointer({ root, ring, ghost, source, setHover });
  useScreenProbe();
  useEffect(() => useEditStore.getState().setBlocked(false), [selection]);

  if (!floor || !root.current) return null;
  const hoverIsSelected = hover && selection.some((r) => sameRef(r, hover.ref)) && (hover.ref.type === 'item' || (hover.surface === surface && inSameStretch(floor, hover, along)));

  return (
    <>
      {selection.map((ref) =>
        ref.type === 'item' ? (
          <ItemHighlight
            key={ref.id}
            root={root.current!}
            id={ref.id}
            selected
            locked={floor.items.find((i) => i.id === ref.id)?.locked}
            ringRef={selection.length === 1 ? ring : undefined}
          />
        ) : (
          <SurfaceHighlight key={ref.id} floor={floor} target={ref} surface={surface} along={along} strong />
        ),
      )}
      {hover &&
        !hoverIsSelected &&
        (hover.ref.type === 'item' ? (
          <ItemHighlight key={`hover-${hover.ref.id}`} root={root.current} id={hover.ref.id} />
        ) : (
          <SurfaceHighlight floor={floor} target={hover.ref} surface={hover.surface} along={hover.along} />
        ))}
      {source && <PlacementGhost key={JSON.stringify(source)} floor={floor} source={source} group={ghost} />}
    </>
  );
}

function inSameStretch(floor: Floor, { ref, surface, along }: Hover, selected: number | null): boolean {
  const wall = ref.type === 'wall' && floor.walls.find((w) => w.id === ref.id);
  if (!wall || (surface !== 'left' && surface !== 'right')) return true;
  const faces = wallFaces(floor, wall);
  return faceAt(faces, surface, along) === faceAt(faces, surface, selected);
}

function usePlacingSource(): ItemSource | null {
  const placing = useSelectionStore((s) => s.tool === 'place');
  const catalogId = useSelectionStore((s) => s.placingCatalogId);
  const assetId = useSelectionStore((s) => s.placingAssetId);
  const customId = useSelectionStore((s) => s.placingCustomId);
  return useMemo(() => {
    if (!placing) return null;
    if (catalogId) return { kind: 'catalog', catalogItemId: catalogId };
    if (assetId) return { kind: 'uploaded', assetId };
    return customId ? { kind: 'custom', customObjectId: customId } : null;
  }, [placing, catalogId, assetId, customId]);
}

/** Lets e2e tests turn a world point into a mouse position over the 3D canvas. */
function useScreenProbe() {
  const camera = useThree((s) => s.camera);
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    registerDebug('worldToClient3D', (x, y, z) => {
      camera.updateMatrixWorld();
      const p = camera.position.clone().set(Number(x), Number(y), Number(z)).project(camera);
      const r = el.getBoundingClientRect();
      return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
    });
  }, [camera, el]);
}

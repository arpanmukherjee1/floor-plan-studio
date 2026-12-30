import { memo, useEffect, useMemo } from 'react';
import { MovingLeaf } from '../../animation/objects/MovingLeaf';
import { findMaterial } from '../../catalog/materials';
import type { Wells } from '../../geometry/stairwell';
import type { Floor, MaterialDef, Quality, Site } from '../../types/model';
import { SurfaceMaterial } from '../materials';
import { buildShell, disposeShell } from './buildShell';
import type { ShellPart } from './types';

export interface ShellProps {
  floor: Floor;
  materials: MaterialDef[];
  site: Site;
  quality: Quality;
  showCeiling: boolean;
  wells?: Wells;
}

/**
 * Everything built into the building: walls, floors, ceilings, trim, doors and windows.
 * Groups carry `userData.ref` and wall/room meshes `userData.surface`, which the edit layer picks by.
 */
export const BuildingShell = memo(function BuildingShell({ floor, materials, site, quality, showCeiling, wells: wellsNow }: ShellProps) {
  const { walls, openings, rooms, height, index } = floor;
  const facadeMaterialId = site.facadeMaterialId;
  const topSlab = showCeiling && site.roof.kind === 'none';
  const detail = quality === 'realistic';
  // same outlines, same object: only moving stairs may rebuild the shell
  const wellKey = JSON.stringify(wellsNow);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- wellKey stands for wellsNow
  const wells = useMemo(() => wellsNow, [wellKey]);
  // Moving furniture replaces `floor` but not these fields, so the shell is only rebuilt when it changes.
  const nodes = useMemo(
    () => buildShell({ walls, openings, rooms, height, index, wells }, { facadeMaterialId, ceiling: showCeiling, topSlab, detail }),
    [walls, openings, rooms, height, index, wells, facadeMaterialId, showCeiling, topSlab, detail],
  );
  useEffect(() => () => disposeShell(nodes), [nodes]);

  const mesh = (part: ShellPart) => {
    const def = findMaterial(materials, part.materialId);
    return (
      <mesh
        key={`${part.materialId}|${part.surface}|${part.castShadow}`}
        geometry={part.geometry}
        castShadow={part.castShadow && detail && !def?.transparent}
        receiveShadow={!def?.transparent}
        userData={{ surface: part.surface }}
      >
        <SurfaceMaterial def={def} quality={quality} />
      </mesh>
    );
  };

  return (
    <group position={[0, floor.elevation, 0]}>
      {nodes.map((node) => (
        <group key={node.ref.id} position={node.position} rotation={[0, node.rotationY, 0]} userData={{ ref: node.ref }}>
          {node.parts.map(mesh)}
          {node.leaves?.map((leaf, i) => (
            <MovingLeaf key={i} leaf={leaf}>{leaf.parts.map(mesh)}</MovingLeaf>
          ))}
        </group>
      ))}
    </group>
  );
});

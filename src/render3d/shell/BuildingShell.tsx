import { memo, useEffect, useMemo } from 'react';
import { findMaterial } from '../../catalog/materials';
import type { Floor, MaterialDef, Quality, Site } from '../../types/model';
import { SurfaceMaterial } from '../materials';
import { buildShell, disposeShell } from './buildShell';

export interface ShellProps {
  floor: Floor;
  materials: MaterialDef[];
  site: Site;
  quality: Quality;
  showCeiling: boolean;
}

/**
 * Everything built into the building: walls, floors, ceilings, trim, doors and windows.
 * Groups carry `userData.ref` and wall/room meshes `userData.surface`, which the edit layer picks by.
 */
export const BuildingShell = memo(function BuildingShell({ floor, materials, site, quality, showCeiling }: ShellProps) {
  const { walls, openings, rooms, height, index } = floor;
  const facadeMaterialId = site.facadeMaterialId;
  const topSlab = showCeiling && site.roof.kind === 'none';
  const detail = quality === 'realistic';
  // Moving furniture replaces `floor` but not these fields, so the shell is only rebuilt when it changes.
  const nodes = useMemo(
    () => buildShell({ walls, openings, rooms, height, index }, { facadeMaterialId, ceiling: showCeiling, topSlab, detail }),
    [walls, openings, rooms, height, index, facadeMaterialId, showCeiling, topSlab, detail],
  );
  useEffect(() => () => disposeShell(nodes), [nodes]);

  return (
    <group position={[0, floor.elevation, 0]}>
      {nodes.map((node) => (
        <group key={node.ref.id} position={node.position} rotation={[0, node.rotationY, 0]} userData={{ ref: node.ref }}>
          {node.parts.map((part) => {
            const def = findMaterial(materials, part.materialId);
            return (
              <mesh
                key={`${part.materialId}|${part.surface}|${part.castShadow}`}
                geometry={part.geometry}
                castShadow={part.castShadow && detail}
                receiveShadow={!def?.transparent}
                userData={{ surface: part.surface }}
              >
                <SurfaceMaterial def={def} quality={quality} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
});

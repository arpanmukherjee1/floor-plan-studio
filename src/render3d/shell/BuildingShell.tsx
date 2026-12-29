import type { Floor, MaterialDef, Quality, Site } from '../../types/model';
import { Openings3D } from './Openings3D';
import { Rooms3D } from './Rooms3D';
import { Walls3D } from './Walls3D';

export interface ShellProps {
  floor: Floor;
  materials: MaterialDef[];
  site: Site;
  quality: Quality;
  showCeiling: boolean;
}

/** Everything built into the building: walls, floors, ceilings, trim, doors and windows. */
export function BuildingShell({ floor, materials, quality, showCeiling }: ShellProps) {
  return (
    <>
      <Rooms3D floor={floor} materials={materials} quality={quality} showCeiling={showCeiling} />
      <Walls3D floor={floor} materials={materials} quality={quality} />
      <Openings3D floor={floor} materials={materials} quality={quality} />
    </>
  );
}

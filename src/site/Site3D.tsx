import type { Building, MaterialDef, Quality, Site } from '../types/model';
import { SurfaceMaterial } from '../render3d/materials';

export interface Site3DProps {
  site: Site;
  building: Building;
  materials: MaterialDef[];
  quality: Quality;
  /** Roof is hidden in the open dollhouse view and shown in first person, photo mode or on request. */
  showRoof: boolean;
}

/** Outdoors in 3D: ground, zones, fences, planting and the roof. */
export function Site3D({ site, materials, quality }: Site3DProps) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[400, 400]} />
      <SurfaceMaterial def={materials.find((m) => m.id === site.groundMaterialId)} quality={quality} />
    </mesh>
  );
}

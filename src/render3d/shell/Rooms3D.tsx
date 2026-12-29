import { useMemo } from 'react';
import { Shape } from 'three';
import { findMaterial } from '../../catalog/materials';
import type { Floor, MaterialDef, Quality } from '../../types/model';
import { SurfaceMaterial } from '../materials3d';

/**
 * Room floor slabs, plus optional ceilings. Floors are always drawn; ceilings only when
 * `showCeiling` is set (first-person), so the orbit view stays an open dollhouse you can see into.
 * Built from each room's polygon (same x/z footprint for both, just different heights).
 */
export function Rooms3D({
  floor,
  materials,
  quality,
  showCeiling,
}: {
  floor: Floor;
  materials: MaterialDef[];
  quality: Quality;
  showCeiling: boolean;
}) {
  const shapes = useMemo(
    () =>
      floor.rooms
        .filter((r) => r.boundary.length >= 3)
        .map((r) => {
          const s = new Shape();
          // rotation.x = -90° maps shape (x, y) -> world (x, 0, -y), so negate y to keep z.
          s.moveTo(r.boundary[0].x, -r.boundary[0].y);
          for (let i = 1; i < r.boundary.length; i++) s.lineTo(r.boundary[i].x, -r.boundary[i].y);
          s.closePath();
          return {
            id: r.id,
            shape: s,
            floorMat: findMaterial(materials, r.floorMaterialId),
            ceilMat: findMaterial(materials, r.ceilingMaterialId),
          };
        }),
    [floor.rooms, materials],
  );

  const ceilingY = floor.elevation + floor.height;

  return (
    <group>
      {shapes.map(({ id, shape, floorMat, ceilMat }) => (
        <group key={id} userData={{ ref: { type: 'room', id } }}>
          {/* floor */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, floor.elevation + 0.012, 0]} receiveShadow userData={{ surface: 'floor' }}>
            <shapeGeometry args={[shape]} />
            <SurfaceMaterial def={floorMat} quality={quality} double />
          </mesh>
          {/* ceiling — double-sided so the underside is lit; same footprint, at ceiling height */}
          {showCeiling && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, ceilingY, 0]} receiveShadow userData={{ surface: 'ceiling' }}>
              <shapeGeometry args={[shape]} />
              <SurfaceMaterial def={ceilMat} quality={quality} double />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

import { memo, useMemo } from 'react';
import { BoxGeometry } from 'three';
import { splitWallIntoBoxes } from '../../geometry/buildScene';
import { normalize, sub } from '../../geometry/vec';
import { wallAngle, wallConnections, wallLength } from '../../geometry/walls';
import { DEFAULT_WALL_MATERIAL_ID, findMaterial } from '../../catalog/materials';
import type { Floor, MaterialDef, Quality } from '../../types/model';
import { metricBoxUV } from '../materials';
import { ColorMaterial, SurfaceMaterial } from '../materials3d';

const BASEBOARD_COLOR = '#e7e2d7'; // painted skirting trim
const BASEBOARD_H = 0.09;

export const Walls3D = memo(function Walls3D({
  floor,
  materials,
  quality,
}: {
  floor: Floor;
  materials: MaterialDef[];
  quality: Quality;
}) {
  const conn = useMemo(() => wallConnections(floor.walls), [floor.walls]);
  const wallMat = findMaterial(materials, DEFAULT_WALL_MATERIAL_ID);

  return (
    <group>
      {floor.walls.map((w) => {
        const len = wallLength(w);
        if (len < 1e-3) return null;
        const dir = normalize(sub(w.end, w.start));
        const theta = wallAngle(w);
        const flags = conn.get(w.id) ?? { start: false, end: false };
        const ext = w.thickness / 2;
        const ops = floor.openings
          .filter((o) => o.hostWallId === w.id)
          .map((o) => ({ offset: o.offset, width: o.width, height: o.height, sillHeight: o.sillHeight }));
        const boxes = splitWallIntoBoxes(len, w.height, ops, flags.start ? ext : 0, flags.end ? ext : 0);
        return boxes.map((b, i) => {
          const along = (b.along0 + b.along1) / 2;
          const boxLen = b.along1 - b.along0;
          const bh = b.y1 - b.y0;
          if (boxLen <= 1e-3 || bh <= 1e-3) return null;
          const cx = w.start.x + dir.x * along;
          const cz = w.start.y + dir.y * along;
          // A baseboard runs along any segment that meets the floor (under windows, not across doors).
          const touchesFloor = b.y0 < 0.01 && quality === 'realistic';
          return (
            <group key={`${w.id}-${i}`}>
              <mesh
                position={[cx, floor.elevation + (b.y0 + b.y1) / 2, cz]}
                rotation={[0, -theta, 0]}
                castShadow
                receiveShadow
              >
                <primitive object={metricBoxUV(new BoxGeometry(boxLen, bh, w.thickness))} attach="geometry" />
                <SurfaceMaterial def={wallMat} quality={quality} />
              </mesh>
              {touchesFloor && (
                <mesh
                  position={[cx, floor.elevation + BASEBOARD_H / 2, cz]}
                  rotation={[0, -theta, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[boxLen, BASEBOARD_H, w.thickness + 0.02]} />
                  <ColorMaterial color={BASEBOARD_COLOR} quality={quality} />
                </mesh>
              )}
            </group>
          );
        });
      })}
    </group>
  );
});

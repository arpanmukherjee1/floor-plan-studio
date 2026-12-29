import { findMaterial } from '../../catalog/materials';
import { openingCenter } from '../../geometry/openings';
import { wallAngle } from '../../geometry/walls';
import type { Floor, MaterialDef, Quality } from '../../types/model';
import { ColorMaterial, SurfaceMaterial } from '../materials3d';

const FRAME_COLOR = '#e7e2d7'; // painted trim, matches baseboards

/** Glass panes for windows, with a painted frame + sill (doors are left as open gaps). */
export function Openings3D({ floor, materials, quality }: { floor: Floor; materials: MaterialDef[]; quality: Quality }) {
  const glass = findMaterial(materials, 'mat.glass.clear');
  const wallMap = new Map(floor.walls.map((w) => [w.id, w]));

  return (
    <group>
      {floor.openings.map((o) => {
        if (o.kind !== 'window') return null;
        const wall = wallMap.get(o.hostWallId);
        if (!wall) return null;
        const c = openingCenter(wall, o.offset);
        const theta = wallAngle(wall);
        const cy = floor.elevation + o.sillHeight + o.height / 2;
        const fw = 0.05; // frame border width
        const depth = wall.thickness + 0.04; // protrude slightly past both wall faces
        const hw = o.width / 2;
        const hh = o.height / 2;
        return (
          <group key={o.id} userData={{ ref: { type: 'opening', id: o.id } }} position={[c.x, cy, c.y]} rotation={[0, -theta, 0]}>
            {/* glass */}
            <mesh>
              <boxGeometry args={[o.width, o.height, 0.02]} />
              <SurfaceMaterial def={glass} quality={quality} />
            </mesh>
            {/* frame: top / bottom / left / right */}
            <mesh position={[0, hh + fw / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[o.width + 2 * fw, fw, depth]} />
              <ColorMaterial color={FRAME_COLOR} quality={quality} />
            </mesh>
            <mesh position={[0, -hh - fw / 2, 0]} castShadow receiveShadow>
              <boxGeometry args={[o.width + 2 * fw, fw, depth]} />
              <ColorMaterial color={FRAME_COLOR} quality={quality} />
            </mesh>
            <mesh position={[-hw - fw / 2, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[fw, o.height, depth]} />
              <ColorMaterial color={FRAME_COLOR} quality={quality} />
            </mesh>
            <mesh position={[hw + fw / 2, 0, 0]} castShadow receiveShadow>
              <boxGeometry args={[fw, o.height, depth]} />
              <ColorMaterial color={FRAME_COLOR} quality={quality} />
            </mesh>
            {/* sill: a ledge below the frame, protruding into the room */}
            <mesh position={[0, -hh - fw - 0.02, 0]} castShadow receiveShadow>
              <boxGeometry args={[o.width + 2 * fw + 0.06, 0.04, depth + 0.1]} />
              <ColorMaterial color={FRAME_COLOR} quality={quality} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

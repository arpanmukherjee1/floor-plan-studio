import { Line } from '@react-three/drei';
import { wallAngle } from '../../geometry/walls';
import type { Floor } from '../../types/model';
import type { EditStore } from './editStore';
import { ACCENT } from './helperStyle';

/** Tinted block with an outline where a door or window would sit in its wall. */
export function OpeningPreview({ floor, opening: o }: { floor: Floor; opening: NonNullable<EditStore['openingPreview']> }) {
  const wall = floor.walls.find((w) => w.id === o.hostWallId);
  if (!wall) return null;
  const angle = wallAngle(wall);
  const [w, h, d] = [o.width / 2, o.height / 2, wall.thickness / 2 + 0.02];
  const frame = (z: number): [number, number, number][] => [[-w, -h, z], [w, -h, z], [w, h, z], [-w, h, z], [-w, -h, z]];
  return (
    <group
      position={[wall.start.x + Math.cos(angle) * o.offset, floor.elevation + o.sillHeight + h, wall.start.y + Math.sin(angle) * o.offset]}
      rotation={[0, -angle, 0]}
      userData={{ helper: true }}
    >
      <mesh renderOrder={6}>
        <boxGeometry args={[2 * w, 2 * h, 2 * d]} />
        <meshBasicMaterial color={ACCENT} transparent opacity={0.35} depthWrite={false} toneMapped={false} />
      </mesh>
      {[-d, d].map((z) => (
        <Line key={z} points={frame(z)} color={ACCENT} lineWidth={2} toneMapped={false} />
      ))}
    </group>
  );
}

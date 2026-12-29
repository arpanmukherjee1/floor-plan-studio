import { useMemo } from 'react';
import { BackSide, DoubleSide, FrontSide, Path, Shape } from 'three';
import { faceAt, wallFaces } from '../../geometry/wallFinishes';
import { wallAngle, wallLength } from '../../geometry/walls';
import type { EntityRef, Floor } from '../../types/model';
import type { Surface } from './editStore';
import { ACCENT } from './helperStyle';

const LIFT = 0.024; // clear of skirting boards and floor finishes

/** Tint over a wall side, floor, ceiling, door or window. Built from the plan, not from the drawn meshes. */
interface Props {
  floor: Floor;
  target: EntityRef;
  surface: Surface | null;
  /** Position on a wall face, which picks the stretch to tint. */
  along?: number | null;
  strong?: boolean;
}

export function SurfaceHighlight({ floor, target, surface, along = null, strong }: Props) {
  const built = useMemo(() => build(floor, target, surface, along), [floor, target, surface, along]);
  if (!built) return null;
  // a wall tint shows only from its own side, so it doesn't veil the room through a cut-away wall
  const side = target.type === 'wall' ? (surface === 'right' ? BackSide : FrontSide) : DoubleSide;
  return (
    <mesh position={built.position} rotation={built.rotation} userData={{ helper: true }} renderOrder={5}>
      <shapeGeometry args={[built.shape]} />
      <meshBasicMaterial color={ACCENT} transparent opacity={strong ? 0.26 : 0.13} side={side} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

type V3 = [number, number, number];

const rectangle = <T extends Path>(p: T, x0: number, y0: number, x1: number, y1: number): T => {
  p.moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, y1).lineTo(x0, y1).closePath();
  return p;
};

function build(floor: Floor, ref: EntityRef, surface: Surface | null, along: number | null): { shape: Shape; position: V3; rotation: V3 } | null {
  if (ref.type === 'room') {
    const room = floor.rooms.find((r) => r.id === ref.id);
    if (!room || room.boundary.length < 3) return null;
    const shape = new Shape();
    room.boundary.forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
    shape.closePath();
    const y = floor.elevation + (surface === 'ceiling' ? floor.height - LIFT : LIFT);
    return { shape, position: [0, y, 0], rotation: [Math.PI / 2, 0, 0] };
  }

  const opening = ref.type === 'opening' ? floor.openings.find((o) => o.id === ref.id) : undefined;
  const wall = floor.walls.find((w) => w.id === (opening?.hostWallId ?? ref.id));
  if (!wall) return null;
  const len = wallLength(wall);
  const shape = new Shape();
  if (opening) {
    rectangle(shape, opening.offset - opening.width / 2, opening.sillHeight, opening.offset + opening.width / 2, opening.sillHeight + opening.height);
  } else {
    const face = faceAt(wallFaces(floor, wall), surface === 'right' ? 'right' : 'left', along);
    const [from, to] = [Math.max(0, face?.from ?? 0), Math.min(len, face?.to ?? len)];
    rectangle(shape, from, 0, to, wall.height);
    for (const o of floor.openings) {
      if (o.hostWallId !== wall.id) continue;
      const x0 = Math.max(from + 0.01, o.offset - o.width / 2);
      const x1 = Math.min(to - 0.01, o.offset + o.width / 2);
      if (x1 <= x0) continue;
      shape.holes.push(rectangle(new Path(), x0, Math.max(0.005, o.sillHeight), x1, Math.min(wall.height - 0.01, o.sillHeight + o.height)));
    }
  }
  const a = wallAngle(wall);
  // left is the +perp side, which is local +Z after turning the wall into place
  const off = opening ? 0 : (surface === 'right' ? -1 : 1) * (wall.thickness / 2 + LIFT);
  return {
    shape,
    position: [wall.start.x - Math.sin(a) * off, floor.elevation, wall.start.y + Math.cos(a) * off],
    rotation: [0, -a, 0],
  };
}

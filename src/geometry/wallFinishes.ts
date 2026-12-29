import type { Floor, Id, Room, Vec2, Wall, WallStretch } from '../types/model';
import { pointInPolygon } from './roomFaces';
import { normalize, perp, sub } from './vec';
import { resolveWallJoints, type FaceSpan, type Side } from './wallJoints';
import { wallLength } from './walls';

/**
 * Which finish each part of a wall carries. A face is one piece until another wall butts against it; from
 * there each room has its own stretch and can be painted on its own. Finishes are stored by position along the
 * wall, so they survive a partition being added, moved or removed.
 */

export interface WallFace {
  wallId: Id;
  side: Side;
  /** Metres from the wall's start, measured to the middle of the walls that butt against the face. */
  from: number;
  to: number;
  /** The room it looks into; undefined outdoors. */
  room?: Room;
}

const cache = new WeakMap<Wall[], Map<Id, Omit<WallFace, 'room'>[]>>();

function facesByWall(walls: Wall[]) {
  let faces = cache.get(walls);
  if (!faces) {
    faces = new Map();
    for (const [wallId, joints] of resolveWallJoints(walls)) {
      const list = (side: Side) => joints[side].map((s: FaceSpan) => ({ wallId, side, from: s.draw0, to: s.draw1 }));
      faces.set(wallId, [...list('left'), ...list('right')]);
    }
    cache.set(walls, faces);
  }
  return faces;
}

/** The faces of one wall, left side first, each with the room it looks into. */
export function wallFaces({ walls, rooms }: Pick<Floor, 'walls' | 'rooms'>, wall: Wall): WallFace[] {
  const dir = normalize(sub(wall.end, wall.start));
  const n = perp(dir);
  return (facesByWall(walls).get(wall.id) ?? []).map((f) => {
    const along = (f.from + f.to) / 2;
    const out = (f.side === 'left' ? 1 : -1) * (wall.thickness / 2 + 0.05);
    const p: Vec2 = { x: wall.start.x + dir.x * along + n.x * out, y: wall.start.y + dir.y * along + n.y * out };
    return { ...f, room: rooms.find((r) => pointInPolygon(p, r.boundary)) };
  });
}

/** Everything that surrounds a room. */
export const facesOfRoom = (floor: Pick<Floor, 'walls'>, room: Room): WallFace[] =>
  floor.walls.flatMap((w) => wallFaces({ walls: floor.walls, rooms: [room] }, w)).filter((f) => f.room);

/** The face at a position along one side; the first face of that side when no position is known. */
export function faceAt(faces: WallFace[], side: Side, along?: number | null): WallFace | undefined {
  const onSide = faces.filter((f) => f.side === side);
  if (along == null || !onSide.length) return onSide[0];
  const off = (f: WallFace) => Math.max(f.from - along, along - f.to);
  return onSide.reduce((best, f) => (off(f) < off(best) ? f : best));
}

/** The finish set for a stretch, or undefined when it follows the automatic one. */
export function finishOf(wall: Wall, { side, from, to }: Pick<WallFace, 'side' | 'from' | 'to'>): Id | undefined {
  // Mostly covered counts: after a partition moves a little, both rooms keep their own colour.
  const overlap = (s: WallStretch) => (s.side === side ? Math.min(to, s.to) - Math.max(from, s.from) : 0);
  const best = wall.stretches?.reduce<WallStretch | undefined>((b, s) => (overlap(s) > (b ? overlap(b) : 0) ? s : b), undefined);
  if (best && overlap(best) >= (to - from) / 2) return best.materialId;
  return side === 'left' ? wall.leftMaterialId : wall.rightMaterialId;
}

/** The wall fields that give one face a new finish and leave the other faces as they are. */
export function paintFace(wall: Wall, { side, from, to }: Pick<WallFace, 'side' | 'from' | 'to'>, materialId: Id): Pick<Wall, 'leftMaterialId' | 'rightMaterialId' | 'stretches'> {
  const whole = from < 0.3 && to > wallLength(wall) - 0.3; // corners are mitred, so ends are not exactly 0 and the length
  const kept = (wall.stretches ?? []).flatMap((s) => {
    if (s.side !== side) return [s];
    if (whole) return [];
    const pieces = [{ ...s, to: Math.min(s.to, from) }, { ...s, from: Math.max(s.from, to) }];
    return pieces.filter((p) => p.to - p.from > 0.01);
  });
  const stretches = whole ? kept : [...kept, { side, from, to, materialId }];
  return {
    ...(whole && { [side === 'left' ? 'leftMaterialId' : 'rightMaterialId']: materialId }),
    stretches: stretches.length ? stretches : undefined,
  };
}

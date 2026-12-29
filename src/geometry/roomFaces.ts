import type { Id, Room, Vec2, Wall } from '../types/model';
import { normalize, perp, sub } from './vec';

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Does this side of the wall look into the polygon anywhere along its length? */
export function sideFaces(wall: Wall, side: 'left' | 'right', poly: Vec2[]): boolean {
  const n = perp(normalize(sub(wall.end, wall.start)));
  const off = (side === 'left' ? 1 : -1) * (wall.thickness / 2 + 0.05);
  return [0.1, 0.3, 0.5, 0.7, 0.9].some((t) =>
    pointInPolygon(
      {
        x: wall.start.x + (wall.end.x - wall.start.x) * t + n.x * off,
        y: wall.start.y + (wall.end.y - wall.start.y) * t + n.y * off,
      },
      poly,
    ),
  );
}

/** The wall faces that surround a room. */
export function wallFacesOfRoom(room: Pick<Room, 'boundary'>, walls: Wall[]): { wallId: Id; side: 'left' | 'right' }[] {
  return walls.flatMap((w) =>
    (['left', 'right'] as const).filter((side) => sideFaces(w, side, room.boundary)).map((side) => ({ wallId: w.id, side })),
  );
}

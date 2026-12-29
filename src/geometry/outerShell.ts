import { newId } from '../lib/id';
import type { Floor, Opening, Wall } from '../types/model';
import { finishOf, wallFaces } from './wallFinishes';

/** Copies of a storey's outer walls with their windows and facade finish: the start of the storey above it. */
export function outerShell(floor: Floor, height = floor.height): { walls: Wall[]; openings: Opening[] } {
  const walls: Wall[] = [];
  const openings: Opening[] = [];
  for (const wall of floor.walls) {
    const faces = wallFaces(floor, wall);
    const outside = faces.find((f) => !f.room);
    if (!outside || faces.every((f) => !f.room)) continue; // inner walls, garden walls
    const facade = finishOf(wall, outside);
    const id = newId();
    walls.push({
      id, start: { ...wall.start }, end: { ...wall.end }, thickness: wall.thickness, height,
      ...(facade && { [outside.side === 'left' ? 'leftMaterialId' : 'rightMaterialId']: facade }),
    });
    for (const o of floor.openings) if (o.hostWallId === wall.id && o.kind === 'window' && o.sillHeight + o.height < height) openings.push({ ...o, id: newId(), hostWallId: id });
  }
  return { walls, openings };
}

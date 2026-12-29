import type { Floor, Opening, Vec2 } from '../../types/model';
import { closestPointOnSegment, dist, lerp, normalize, sub } from '../../geometry/vec';

/** A door, window or gap in an outside wall, placed on the facade. */
export interface FacadeOpening {
  opening: Opening;
  /** Centre on the outer wall face. */
  at: Vec2;
  /** Along the wall, so that `out` points away from the building. */
  along: Vec2;
  out: Vec2;
  width: number;
  /** Above the finished floor. */
  y0: number;
  y1: number;
}

export function facadeOpenings(floor: Pick<Floor, 'walls' | 'openings'>, outlines: Vec2[][]): FacadeOpening[] {
  const found: FacadeOpening[] = [];
  for (const opening of floor.openings) {
    const wall = floor.walls.find((w) => w.id === opening.hostWallId);
    if (!wall) continue;
    const centre = lerp(wall.start, wall.end, opening.offset / (dist(wall.start, wall.end) || 1));
    const edge = outlines
      .flatMap((o) => o.map((a, i) => [a, o[(i + 1) % o.length]] as const))
      .find(([a, b]) => dist(centre, closestPointOnSegment(centre, a, b).point) < wall.thickness / 2 + 0.05);
    if (!edge) continue;
    const along = normalize(sub(edge[1], edge[0]));
    found.push({
      opening,
      at: closestPointOnSegment(centre, ...edge).point,
      along,
      out: { x: along.y, y: -along.x },
      width: opening.width,
      y0: Math.max(0, opening.sillHeight),
      y1: Math.min(wall.height - 0.05, opening.sillHeight + opening.height),
    });
  }
  return found;
}

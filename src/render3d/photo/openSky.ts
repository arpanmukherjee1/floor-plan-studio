/**
 * Where daylight enters the building: glazed doors, windows and plain openings in outside walls, and the rooms
 * behind them. The photo renderer aims its light samples through these. Pure maths, no three.js.
 */
import { doorStyle, goesUp, openingCenter, wallDir, wallNormal } from '../../geometry/openings';
import { pointInPolygon } from '../../site/geometry/polygon';
import type { Building, Opening, Vec2 } from '../../types/model';

type V3 = [number, number, number];

export interface Portal {
  center: V3;
  /** Unit vector along the wall; the opening is upright. */
  along: V3;
  width: number;
  height: number;
}

export interface OpenSky {
  portals: Portal[];
  /** One box per room, [min, max]. */
  rooms: [V3, V3][];
}

const MARGIN = 0.05; // m; wall faces sit just outside the room outline
const PROBE = 0.15; // m beyond the wall face, to see which side is indoors
/** Every one costs a little in each light sample; more than this and the smallest are left out. */
const MAX_PORTALS = 16;
const MAX_ROOMS = 32;

const letsLightIn = (o: Opening) => o.kind !== 'door' || ['glazed', 'sliding'].includes(doorStyle(o)) || (goesUp(doorStyle(o)) && !!o.flipFacing);

export function openSky(building: Pick<Building, 'floors'>): OpenSky {
  const portals: Portal[] = [];
  const rooms: [V3, V3][] = [];
  for (const floor of building.floors) {
    const indoors = (p: Vec2) => floor.rooms.some((r) => pointInPolygon(p, r.boundary));
    for (const r of floor.rooms) {
      const xs = r.boundary.map((p) => p.x);
      const zs = r.boundary.map((p) => p.y);
      rooms.push([
        [Math.min(...xs) - MARGIN, floor.elevation - MARGIN, Math.min(...zs) - MARGIN],
        [Math.max(...xs) + MARGIN, floor.elevation + floor.height + MARGIN, Math.max(...zs) + MARGIN],
      ]);
    }
    for (const o of floor.openings) {
      const wall = floor.walls.find((w) => w.id === o.hostWallId);
      if (!wall || !letsLightIn(o)) continue;
      const c = openingCenter(wall, o.offset);
      const n = wallNormal(wall);
      const d = wall.thickness / 2 + PROBE;
      if (indoors({ x: c.x + n.x * d, y: c.y + n.y * d }) === indoors({ x: c.x - n.x * d, y: c.y - n.y * d })) continue;
      const dir = wallDir(wall);
      portals.push({ center: [c.x, floor.elevation + o.sillHeight + o.height / 2, c.y], along: [dir.x, 0, dir.y], width: o.width, height: o.height });
    }
  }
  portals.sort((a, b) => b.width * b.height - a.width * a.height);
  return { portals: portals.slice(0, MAX_PORTALS), rooms: rooms.slice(0, MAX_ROOMS) };
}

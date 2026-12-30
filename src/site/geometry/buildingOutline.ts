import type { Building, Floor, Vec2, Wall } from '../../types/model';
import { detectRooms } from '../../geometry/rooms';
import { closestPointOnSegment, dist, mid } from '../../geometry/vec';
import { endpointKey } from '../../geometry/walls';
import { area, offsetPolygon, orient, pointInPolygon, signedArea, simplify } from './polygon';

/** Outer outlines of the building (outside wall faces), from the wall graph. Used by roof, grass and presets. */

/**
 * One outline per detached wing. Room edges shared by two rooms cancel out; what is left is the
 * outside line, pushed out by half the thickness of the wall it runs along.
 */
export function floorOutlines(floor: Pick<Floor, 'walls'>): Vec2[][] {
  const edges = new Map<string, [Vec2, Vec2]>();
  for (const room of detectRooms(floor.walls)) {
    room.boundary.forEach((a, i) => {
      const b = room.boundary[(i + 1) % room.boundary.length];
      if (!edges.delete(`${endpointKey(b)}|${endpointKey(a)}`)) edges.set(`${endpointKey(a)}|${endpointKey(b)}`, [a, b]);
    });
  }
  const from = new Map([...edges.values()].map((e) => [endpointKey(e[0]), e]));
  const loops: Vec2[][] = [];
  while (from.size) {
    const loop: Vec2[] = [];
    let e = from.values().next().value;
    while (e) {
      loop.push(e[0]);
      from.delete(endpointKey(e[0]));
      e = from.get(endpointKey(e[1]));
    }
    if (loop.length > 2 && signedArea(loop) > 0.5) loops.push(loop); // negative loops are inner courtyards
  }
  return loops.map((loop) => {
    const line = orient(simplify(loop));
    return offsetPolygon(line, line.map((a, i) => halfThickness(mid(a, line[(i + 1) % line.length]), floor.walls)));
  });
}

function halfThickness(p: Vec2, walls: Wall[]): number {
  let best = Infinity;
  let half = 0.05;
  for (const w of walls) {
    const d = dist(p, closestPointOnSegment(p, w.start, w.end).point);
    if (d < best - 1e-4) {
      best = d;
      half = w.thickness / 2;
    }
  }
  return half;
}

export const topFloor = (building: Building): Floor | undefined =>
  building.floors.filter((f) => f.walls.length >= 3).at(-1);

/** Outlines at ground level, largest first. */
export function groundOutlines(building: Building): Vec2[][] {
  const ground = building.floors.find((f) => f.walls.length >= 3);
  return ground ? floorOutlines(ground).sort((a, b) => area(b) - area(a)) : [];
}

/** World height of the walls an outline runs along. */
export function outlineTop(floor: Floor, outline: Vec2[]): number {
  const heights = floor.walls.filter((w) => {
    const m = mid(w.start, w.end);
    return outline.some((a, i) => dist(m, closestPointOnSegment(m, a, outline[(i + 1) % outline.length]).point) < w.thickness / 2 + 0.02);
  }).map((w) => w.height);
  return heights.length ? floor.elevation + Math.max(...heights) : wallTop(floor);
}

/** Outlines that carry a roof: all of the top storey, and on lower ones the wings nothing is built on. */
export function roofOutlines(building: Building): { floor: Floor; outline: Vec2[] }[] {
  const built = building.floors.filter((f) => f.walls.length >= 3);
  return built.flatMap((floor, i) => {
    const above = built[i + 1] ? floorOutlines(built[i + 1]) : [];
    return floorOutlines(floor).filter((o) => !above.some((a) => overlap(a, o))).map((outline) => ({ floor, outline }));
  });
}

const middle = (poly: Vec2[]): Vec2 => ({ x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length });
const overlap = (a: Vec2[], b: Vec2[]): boolean =>
  [middle(a), ...offsetPolygon(orient(a), -0.3)].some((p) => pointInPolygon(p, b)) || [middle(b), ...offsetPolygon(orient(b), -0.3)].some((p) => pointInPolygon(p, a));

/** World height of the wall tops of a floor. */
export const wallTop = (floor: Floor): number =>
  floor.elevation + Math.max(...floor.walls.map((w) => w.height), 0);

import type { Floor, Id, Opening, Vec2, Wall } from '../types/model';
import { clampOffset } from './openings';
import { add, closestPointOnSegment, dist, dot, normalize, perp, scale, sub } from './vec';
import { endpointKey, wallLength } from './walls';

/** Moving walls and corners while everything attached keeps up. Pure: takes a storey, gives new walls and openings. */

type Plan = Pick<Floor, 'walls' | 'openings'>;
type Ends = Pick<Wall, 'start' | 'end'>;

/** New end points for some walls. Doors, windows and paint stay where they are in the room, not relative to the wall's start. */
function reshape(plan: Plan, ends: Map<Id, Ends>): Plan {
  const shift = new Map<Id, number>();
  const walls = plan.walls.map((w) => {
    const next = ends.get(w.id);
    if (!next || dist(next.start, next.end) < 0.05) return w;
    const by = dot(sub(next.start, w.start), normalize(sub(w.end, w.start)));
    shift.set(w.id, by);
    const stretches = w.stretches?.map((s) => ({ ...s, from: s.from - by, to: s.to - by }));
    return { ...w, ...next, ...(stretches && { stretches }) };
  });
  const byId = new Map(walls.map((w) => [w.id, w]));
  const openings = plan.openings.map((o): Opening => {
    const wall = shift.has(o.hostWallId) && byId.get(o.hostWallId);
    return wall ? { ...o, offset: clampOffset(o.offset - shift.get(wall.id)!, o.width, wallLength(wall)) } : o;
  });
  return { walls, openings };
}

/** Move a shared corner; every wall that ends there follows. */
export function moveCorner(plan: Plan, corner: Vec2, to: Vec2): Plan {
  const key = endpointKey(corner);
  const ends = new Map<Id, Ends>();
  for (const w of plan.walls) {
    const [start, end] = [endpointKey(w.start) === key, endpointKey(w.end) === key];
    if (start || end) ends.set(w.id, { start: start ? to : w.start, end: end ? to : w.end });
  }
  return reshape(plan, ends);
}

/** Push a wall sideways. Walls joined to it, at its corners or along it, get longer or shorter. */
export function moveWall(plan: Plan, id: Id, by: Vec2, step = 0.05): Plan {
  const wall = plan.walls.find((w) => w.id === id);
  if (!wall) return plan;
  const normal = perp(normalize(sub(wall.end, wall.start)));
  const d = scale(normal, Math.round(dot(by, normal) / step) * step);
  const attached = (p: Vec2) => dist(p, closestPointOnSegment(p, wall.start, wall.end).point) < wall.thickness / 2;
  const ends = new Map<Id, Ends>([[id, { start: add(wall.start, d), end: add(wall.end, d) }]]);
  for (const w of plan.walls) {
    if (w.id === id) continue;
    const [start, end] = [attached(w.start), attached(w.end)];
    if (start || end) ends.set(w.id, { start: start ? add(w.start, d) : w.start, end: end ? add(w.end, d) : w.end });
  }
  return reshape(plan, ends);
}

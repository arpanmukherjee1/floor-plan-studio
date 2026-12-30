import { closestPointOnSegment, normalize, perp, sub } from '../../geometry/vec';
import { wallCollisionSegments, type CollSeg } from '../../geometry/collision';
import { openingCenter } from '../../geometry/openings';
import { pointInPolygon } from '../../geometry/roomFaces';
import { polygonCentroid } from '../../geometry/rooms';
import { itemFootprint } from '../../render2d/itemFootprint';
import { getCatalogItem } from '../../catalog/registry';
import { customObjectSize } from '../../objects/bounds';
import type { ProjectDoc } from '../../state/projectStore';
import type { Floor, Opening, Room, Vec2 } from '../../types/model';

/** What a camera has to know about the plan: what it would bump into, and how to get round it. Pure maths. */

/** Distance a camera keeps from walls. */
export const BODY = 0.22;
const STEP = 0.1; // m between checks along a line

export const clearance = (p: Vec2, segs: CollSeg[]): number =>
  Math.min(Infinity, ...segs.map((s) => Math.hypot(...Object.values(sub(p, closestPointOnSegment(p, s.a, s.b).point))) - s.half));

/** Can a camera go straight from a to b? Its ends may stand closer to a wall. */
export function isClear(a: Vec2, b: Vec2, segs: CollSeg[], body = BODY): boolean {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(1, Math.ceil(length / STEP));
  for (let i = 1; i < n; i++) if (clearance({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }, segs) < body) return false;
  return true;
}

const passable = (o: Opening) => o.kind !== 'window' && o.sillHeight <= 0.2;

/** Two points in front of and behind a doorway. */
export function doorway(floor: Pick<Floor, 'walls'>, o: Opening, away = 0.5): [Vec2, Vec2] | null {
  const wall = floor.walls.find((w) => w.id === o.hostWallId);
  if (!wall) return null;
  const c = openingCenter(wall, o.offset);
  const n = perp(normalize(sub(wall.end, wall.start)));
  const d = wall.thickness / 2 + away;
  return [{ x: c.x + n.x * d, y: c.y + n.y * d }, { x: c.x - n.x * d, y: c.y - n.y * d }];
}

/** Shortest way through the doors from a to b, ends included. Null when no door leads there. */
export function route(floor: Pick<Floor, 'walls' | 'openings'>, a: Vec2, b: Vec2): Vec2[] | null {
  const segs = wallCollisionSegments(floor.walls, floor.openings);
  if (isClear(a, b, segs)) return [a, b];
  const nodes = [a, b, ...floor.openings.filter(passable).flatMap((o) => doorway(floor, o) ?? [])];
  const best = nodes.map((_, i) => (i ? Infinity : 0));
  const from = nodes.map(() => -1);
  const open = new Set(nodes.keys());
  while (open.size) {
    const i = [...open].reduce((x, y) => (best[y] < best[x] ? y : x));
    open.delete(i);
    if (i === 1 || best[i] === Infinity) break;
    for (const j of open) {
      const d = best[i] + Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      if (d >= best[j] || !isClear(nodes[i], nodes[j], segs)) continue;
      best[j] = d;
      from[j] = i;
    }
  }
  if (best[1] === Infinity) return null;
  const path: Vec2[] = [];
  for (let i = 1; i >= 0; i = from[i]) path.unshift(nodes[i]);
  return path;
}

const TALL = 1.1; // m; lower things are looked over

/** Catalog items without a height setting that reach eye level. */
const TALL_ONES = /fridge|tall|floor\.lamp|parasol|tree|column/;

/** Footprints of furniture that would stand in the way of a camera at eye level. */
export function tallThings(floor: Floor, doc: ProjectDoc): (p: Vec2) => number {
  const boxes = floor.items.flatMap((item) => {
    const { source, transform: t } = item;
    const def = source.kind === 'catalog' ? getCatalogItem(source.catalogItemId) : undefined;
    const custom = source.kind === 'custom' ? doc.customObjects.find((o) => o.id === source.customObjectId) : undefined;
    if ((def?.mount ?? custom?.mount) === 'ceiling') return [];
    const listed = def && 'params' in def.build ? def.build.params.find((x) => x.key === 'height')?.default : undefined;
    const h = def ? Number(item.params?.height ?? listed ?? (TALL_ONES.test(def.id) ? 2 : 0.8)) : custom ? customObjectSize(custom).h : 2;
    if (h * t.scale.y + t.position.y < TALL) return [];
    const { w, d } = itemFootprint(item, doc);
    return [{ x: t.position.x, y: t.position.z, w: w / 2, d: d / 2, c: Math.cos(t.rotationY), s: Math.sin(t.rotationY) }];
  });
  return (p) =>
    Math.min(Infinity, ...boxes.map((b) => {
      const [dx, dy] = [p.x - b.x, p.y - b.y];
      const u = Math.abs(dx * b.c + dy * b.s) - b.w;
      const v = Math.abs(dy * b.c - dx * b.s) - b.d;
      return Math.hypot(Math.max(0, u), Math.max(0, v));
    }));
}

export interface RoomView {
  from: Vec2;
  to: Vec2;
  look: Vec2;
}

/** A good place to look at a room from, and a short way into it: from a free corner, along the longest view. */
export function roomView(floor: Floor, room: Room, doc: ProjectDoc): RoomView {
  const segs = wallCollisionSegments(floor.walls, []);
  const things = tallThings(floor, doc);
  const poly = room.boundary;
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const spots: Vec2[] = [];
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.25)
    for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.25) {
      const p = { x, y };
      if (pointInPolygon(p, poly) && clearance(p, segs) > 0.4) spots.push(p);
    }
  const centre = polygonCentroid(poly);
  if (!spots.length) return { from: centre, to: centre, look: { x: centre.x + 1, y: centre.y } };
  const free = spots.filter((p) => things(p) > 0.35);
  const usable = free.length ? free : spots;
  // the middle of what there is to see
  const inside = floor.items.filter((i) => pointInPolygon({ x: i.transform.position.x, y: i.transform.position.z }, poly)).map((i) => ({ x: i.transform.position.x, y: i.transform.position.z }));
  const look = inside.length > 3 ? { x: inside.reduce((s, p) => s + p.x, 0) / inside.length, y: inside.reduce((s, p) => s + p.y, 0) / inside.length } : centre;
  const open = (a: Vec2, b: Vec2) => {
    if (!isClear(a, b, segs, 0.02)) return false;
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.2);
    for (let i = 1; i < n * 0.8; i++) if (things({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }) < 0.05) return false;
    return true;
  };
  const far = (p: Vec2) => Math.hypot(p.x - look.x, p.y - look.y);
  const ranked = [...usable].sort((a, b) => far(b) - far(a));
  const from = ranked.find((p) => open(p, look)) ?? ranked[0];
  // end nearer and a little to the side, so things shift against each other
  const reach = far(from);
  const goal = { x: from.x + (look.x - from.x) * 0.4 - (look.y - from.y) * 0.22, y: from.y + (look.y - from.y) * 0.4 + (look.x - from.x) * 0.22 };
  const nearGoal = [...usable]
    .filter((p) => Math.hypot(p.x - from.x, p.y - from.y) <= reach * 0.6 && isClear(from, p, segs) && [0.25, 0.5, 0.75].every((k) => things({ x: from.x + (p.x - from.x) * k, y: from.y + (p.y - from.y) * k }) > 0.2))
    .sort((a, b) => Math.hypot(a.x - goal.x, a.y - goal.y) - Math.hypot(b.x - goal.x, b.y - goal.y));
  return { from, to: nearGoal[0] ?? from, look };
}

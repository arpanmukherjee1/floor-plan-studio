import { pointInPolygon } from '../../geometry/roomFaces';
import { polygonCentroid } from '../../geometry/rooms';
import { doorStyle, forVisitors, openingCenter } from '../../geometry/openings';
import { normalize, perp, sub } from '../../geometry/vec';
import { newId } from '../../lib/id';
import { planBed, type TREES } from '../../site/planting/plantingPlan';
import { groundOutlines, topFloor, wallTop } from '../../site/geometry/buildingOutline';
import type { ProjectDoc } from '../../state/projectStore';
import type { FilmShot, Floor, Opening, Room, Vec2 } from '../../types/model';
import type { CameraPose } from './path';
import { roomView, route } from './plan';

/** Camera moves worth watching, worked out from the building. Pure maths. */

type V3 = [number, number, number];
export type Shot = Omit<FilmShot, 'id'>;
const EYE = 1.45; // m, a little below eye level: more floor, less ceiling
const DEG = Math.PI / 180;

export const withIds = (shots: Shot[]): FilmShot[] => shots.map((s) => ({ ...s, id: newId() }));

export interface Mass {
  centre: Vec2;
  /** Radius around the centre that holds the building. */
  radius: number;
  height: number;
  /** Direction the front door looks, in radians on the plan. */
  front: number;
  trees: { x: number; y: number; r: number; from: number; to: number }[];
}

/** Crowns of the trees in the garden, generously: height and radius of a grown one. */
const CROWNS: Record<(typeof TREES)[number], [height: number, radius: number]> = { maple: [5.8, 2.1], olive: [4, 1.5], birch: [6.8, 1.7], cherry: [5, 2.1], cypress: [6, 0.8] };

const treesOf = (site: ProjectDoc['site']): Mass['trees'] =>
  site.zones.filter((z) => z.kind === 'bed').flatMap((z) =>
    planBed(z).flatMap(({ kind, x, y, scale }) => {
      const crown = CROWNS[kind as keyof typeof CROWNS];
      return crown ? [{ x, y, r: crown[1] * scale, from: 1, to: crown[0] * scale }] : [];
    }),
  );

export function massOf(doc: Pick<ProjectDoc, 'building' | 'site'>): Mass {
  const { building, site } = doc;
  const outline = groundOutlines(building).flat();
  const points = outline.length ? outline : building.floors.flatMap((f) => [...f.walls.flatMap((w) => [w.start, w.end]), ...f.items.map((i) => ({ x: i.transform.position.x, y: i.transform.position.z })), ...(f.structure ?? []).flatMap((m) => [{ x: m.from.x, y: m.from.z }, { x: m.to.x, y: m.to.z }])]);
  if (!points.length) points.push(...site.zones.flatMap((z) => z.boundary));
  if (!points.length) return { centre: { x: 0, y: 0 }, radius: 5, height: 3, front: Math.PI / 2, trees: [] };
  const [x0, x1] = [Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x))];
  const [y0, y1] = [Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y))];
  const top = topFloor(building);
  const pitched = site.roof.kind === 'gable' || site.roof.kind === 'hip';
  const members = building.floors.flatMap((f) => (f.structure ?? []).map((m) => f.elevation + Math.max(m.from.y, m.to.y)));
  const height = Math.max(2.5, ...members, top ? wallTop(top) + (pitched ? (Math.min(x1 - x0, y1 - y0) / 2) * Math.tan(site.roof.pitchDeg * DEG) : 0.3) : 0);
  const door = frontDoor(doc);
  return { centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, radius: Math.max(3, Math.hypot(x1 - x0, y1 - y0) / 2), height, front: door ? Math.atan2(door.out.y, door.out.x) : Math.PI / 2, trees: treesOf(site) };
}

export interface FrontDoor {
  floor: Floor;
  opening: Opening;
  at: Vec2;
  /** Unit vector away from the house. */
  out: Vec2;
}

/** The hinged door a visitor would use; garden and loading doors only when there is no other. */
export function frontDoor({ building }: Pick<ProjectDoc, 'building'>): FrontDoor | null {
  const floor = building.floors.find((f) => f.walls.length >= 3);
  if (!floor) return null;
  const inside = (p: Vec2) => floor.rooms.some((r) => pointInPolygon(p, r.boundary));
  const found = floor.openings.flatMap((opening): FrontDoor[] => {
    const wall = floor.walls.find((w) => w.id === opening.hostWallId);
    if (opening.kind !== 'door' || !wall) return [];
    const at = openingCenter(wall, opening.offset);
    const n = perp(normalize(sub(wall.end, wall.start)));
    const [l, r] = [1, -1].map((s) => inside({ x: at.x + n.x * s * 0.4, y: at.y + n.y * s * 0.4 }));
    return l === r ? [] : [{ floor, opening, at, out: l ? { x: -n.x, y: -n.y } : n }];
  });
  return found.find((d) => forVisitors(doorStyle(d.opening))) ?? found[0] ?? null;
}

/** Distance from which a ball of this radius just fills the height of the picture. */
const fitting = (radius: number, fov: number): number => radius / Math.sin((fov / 2) * DEG);

export interface Around {
  /** Angles on the plan relative to the front, degrees. */
  from: number;
  to: number;
  /** Camera height over the distance to the middle, as an angle in degrees. */
  pitch: [number, number];
  /** 1 = the building just fits. */
  distance?: [number, number];
  fov?: number;
}

/** Fly around the building on an arc. */
export function around(mass: Mass, { from, to, pitch, distance = [1, 1], fov = 40 }: Around): Pick<Shot, 'camera' | 'fov'> {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 20));
  const middle: V3 = [mass.centre.x, mass.height * 0.4, mass.centre.y];
  // the picture is wider than high, and a house lower than wide
  const reach = fitting(Math.max(mass.radius * 0.7, mass.height * 0.85), fov);
  const camera = Array.from({ length: n + 1 }, (_, i): CameraPose => {
    const u = i / n;
    const angle = mass.front + (from + (to - from) * u) * DEG;
    const tilt = (pitch[0] + (pitch[1] - pitch[0]) * u) * DEG;
    const r = reach * (distance[0] + (distance[1] - distance[0]) * u);
    const flat = Math.max(r * Math.cos(tilt), pitch[0] < 40 ? mass.radius + 2.5 : 0);
    return { position: [mass.centre.x + Math.cos(angle) * flat, Math.max(1.6, middle[1] + r * Math.sin(tilt)), mass.centre.y + Math.sin(angle) * flat], target: middle };
  });
  return { camera, fov };
}

/** Does a tree stand between the camera and the building, or around the camera? */
function hidden({ position: p, target: t }: CameraPose, { trees, radius }: Mass): boolean {
  const flat = Math.hypot(t[0] - p[0], t[2] - p[2]);
  const until = Math.max(0.1, 1 - (radius * 0.6) / Math.max(flat, 1e-6)); // from there on it is the building
  return trees.some((c) => {
    for (let u = 0; u <= until; u += 0.04) {
      const y = p[1] + (t[1] - p[1]) * u;
      const off = Math.hypot(p[0] + (t[0] - p[0]) * u - c.x, p[2] + (t[2] - p[2]) * u - c.y);
      // right in front of the lens a branch is as bad as a whole crown
      if (y > c.from && y < c.to + 0.5 && off < c.r * (u < 0.3 ? 1.5 : 0.6)) return true;
    }
    return false;
  });
}

/** Turn and raise an arc so that trees hide as little as possible. */
export function clearOfTrees(mass: Mass, arc: Around): Around {
  if (!mass.trees.length) return arc;
  let best = arc;
  let least = Infinity;
  for (const lift of [0, 5, 10, 15])
    for (const turn of [0, 20, -20, 40, -40, 70, -70, 100, -100, 140, -140, 180]) {
      const tried: Around = { ...arc, from: arc.from + turn, to: arc.to + turn, pitch: [arc.pitch[0] + lift, arc.pitch[1] + lift] };
      if (arc.pitch[0] < 40 && Math.max(...tried.pitch) > 38) continue; // steeper would lift the roof off
      const { camera } = around(mass, tried);
      const cost = camera.filter((c) => hidden(c, mass)).length / camera.length + lift * 0.012 + Math.abs(turn) * 0.0015;
      if (cost < least) [best, least] = [tried, cost];
    }
  return best;
}

/** From a free corner a little way into the room. */
export function roomShot(doc: ProjectDoc, floor: Floor, room: Room): Pick<Shot, 'camera' | 'fov'> {
  const { from, to, look } = roomView(floor, room, doc);
  const y = floor.elevation + EYE;
  const target: V3 = [look.x, floor.elevation + 1.0, look.y];
  return { fov: 62, camera: [{ position: [from.x, y, from.y], target }, { position: [to.x, y - 0.1, to.y], target }] };
}

/** Walk along points on the plan, looking ahead. */
export function walkShot(floor: Floor, points: Vec2[], lookAt?: Vec2): Pick<Shot, 'camera' | 'fov'> {
  const y = floor.elevation + 1.55;
  const end = points[points.length - 1];
  const before = points[points.length - 2] ?? end;
  const on = lookAt ?? { x: end.x * 2 - before.x, y: end.y * 2 - before.y };
  return {
    fov: 60,
    camera: points.map((p, i) => {
      // look at a place further along, so turns start early like a person's do
      const next = points[i + 2] ?? on;
      return { position: [p.x, y, p.y], target: [next.x, floor.elevation + 1.35, next.y] };
    }),
  };
}

/** From the path through the front door into the room behind it. */
export function arrival(doc: ProjectDoc): { shot: Pick<Shot, 'camera' | 'fov'>; room: Room | undefined } | null {
  const door = frontDoor(doc);
  if (!door) return null;
  const { floor, at, out } = door;
  const p = (d: number): Vec2 => ({ x: at.x + out.x * d, y: at.y + out.y * d });
  const behind = p(-0.6);
  const room = floor.rooms.find((r) => pointInPolygon(behind, r.boundary));
  if (!room) return null;
  const { look } = roomView(floor, room, doc);
  // into the open, but not further than the middle of the room
  const inside = route(floor, p(-1), { x: p(-1.6).x + (look.x - p(-1.6).x) * 0.35, y: p(-1.6).y + (look.y - p(-1.6).y) * 0.35 });
  return { room, shot: walkShot(floor, [p(4.2), p(2), p(0), ...(inside ?? [p(-1), p(-1.6)])], look) };
}

const STEEP = 40 * DEG;

/** Looking steeply down into the building takes its roof off, like a doll's house. */
export function looksInside(shot: Pick<FilmShot, 'camera'>): boolean {
  return shot.camera.every(({ position: p, target: t }) => Math.atan2(p[1] - t[1], Math.hypot(p[0] - t[0], p[2] - t[2])) > STEEP);
}

/** Rooms worth showing, best first. */
export function showRooms(doc: Pick<ProjectDoc, 'building'>, limit = 5): { floor: Floor; room: Room }[] {
  return doc.building.floors
    .flatMap((floor) => floor.rooms.map((room) => ({ floor, room, things: floor.items.filter((i) => pointInPolygon({ x: i.transform.position.x, y: i.transform.position.z }, room.boundary)).length })))
    .filter(({ room }) => room.areaSqm > 3)
    .sort((a, b) => b.room.areaSqm * (1 + Math.min(b.things, 20) / 10) - a.room.areaSqm * (1 + Math.min(a.things, 20) / 10))
    .slice(0, limit);
}

/** Order rooms so each is close to the one before, starting at the door. */
export function inWalkingOrder<T extends { room: Room; floor: Floor }>(rooms: T[], start: Vec2 | undefined): T[] {
  const rest = [...rooms];
  const out: T[] = [];
  let at = start ?? (rooms[0] ? polygonCentroid(rooms[0].room.boundary) : { x: 0, y: 0 });
  let level = -Infinity;
  while (rest.length) {
    const cost = (r: T) => {
      const c = polygonCentroid(r.room.boundary);
      return Math.hypot(c.x - at.x, c.y - at.y) + Math.abs(r.floor.elevation - (level === -Infinity ? 0 : level)) * 100;
    };
    const next = rest.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    rest.splice(rest.indexOf(next), 1);
    out.push(next);
    at = polygonCentroid(next.room.boundary);
    level = next.floor.elevation;
  }
  return out;
}

export const findRoom = (doc: Pick<ProjectDoc, 'building'>, name: string): { floor: Floor; room: Room } | undefined => {
  const all = doc.building.floors.flatMap((floor) => floor.rooms.map((room) => ({ floor, room })));
  const want = name.trim().toLowerCase();
  return all.find(({ room }) => room.id === name || room.name.toLowerCase() === want) ?? all.find(({ room }) => room.name.toLowerCase().includes(want));
};

/** Seconds a move of this length should take: brisk outside, strolling indoors. */
export function paced(camera: CameraPose[], speed: number, min = 4, max = 14): number {
  const length = camera.slice(1).reduce((s, c, i) => s + Math.hypot(...c.position.map((v, k) => v - camera[i].position[k])), 0);
  return Math.round(Math.min(max, Math.max(min, length / speed)));
}


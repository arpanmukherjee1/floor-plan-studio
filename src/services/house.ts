import { itemDims } from '../catalog/dims';
import { itemElevation } from '../catalog/placement';
import { getCatalogItem } from '../catalog/registry';
import { pointInPolygon } from '../geometry/roomFaces';
import { detectRooms } from '../geometry/rooms';
import { add, closestPointOnSegment, dist, dot, normalize, perp, rotate, scale, sub } from '../geometry/vec';
import { wallFaces } from '../geometry/wallFinishes';
import { wallLength } from '../geometry/walls';
import { doorStyle, forVisitors } from '../geometry/openings';
import { objectLight } from '../objects/glow';
import { floorOutlines } from '../site/geometry/buildingOutline';
import { area, boundsOf, offsetPolygon } from '../site/geometry/polygon';
import type { Building, CustomObject, Floor, Id, MaterialDef, Opening, PlacedItem, Project, Site, Vec2, Wall } from '../types/model';

/** The building as an installer reads it: what each room is for, what stands in it and where a wall is free. */

export type Source = Pick<Project, 'building' | 'site' | 'customObjects' | 'materials' | 'settings'>;

export type RoomUse =
  | 'kitchen' | 'bathroom' | 'wc' | 'bedroom' | 'living' | 'dining' | 'study' | 'circulation' | 'utility' | 'garage' | 'hall' | 'other';

export type DeviceKind =
  | 'sink' | 'hob' | 'oven' | 'cooker' | 'dishwasher' | 'washer' | 'fridge' | 'hood' | 'wc' | 'basin' | 'bath' | 'shower' | 'waterHeater'
  | 'towelRail' | 'tv' | 'desk' | 'bed' | 'sofa' | 'worktop' | 'table' | 'tall' | 'fireplace' | 'lamp' | 'plugLamp' | 'stairs';

export interface Device {
  id: Id;
  kind: DeviceKind;
  item: PlacedItem;
  name: string;
  at: Vec2;
  /** Middle of its back edge, where it meets the wall. */
  back: Vec2;
  front: Vec2;
  w: number;
  d: number;
  /** Lamps only: height of the light above this floor, and how it hangs. */
  y: number;
  mount: 'floor' | 'wall' | 'ceiling' | 'surface';
  room?: RoomInfo;
}

export interface RoomInfo {
  id: Id;
  name: string;
  use: RoomUse;
  /** An open-plan room can also hold the kitchen. */
  hasKitchen: boolean;
  wet: boolean;
  area: number;
  boundary: Vec2[];
  centre: Vec2;
  devices: Device[];
  faces: Face[];
  doors: Door[];
}

/** One stretch of wall inside a room, or outdoors when `room` is unset. */
export interface Face {
  wall: Wall;
  side: 'left' | 'right';
  room?: RoomInfo;
  /** On the finished face; `dir` runs along the wall from its start, `out` points away from it. */
  origin: Vec2;
  dir: Vec2;
  out: Vec2;
  from: number;
  to: number;
  exterior: boolean;
}

export interface Door {
  opening: Opening;
  wall: Wall;
  /** Middle of the opening on the wall's centre line. */
  at: Vec2;
  /** From the hinge towards the handle. */
  handle: Vec2;
  exterior: boolean;
}

export interface Spot {
  at: Vec2;
  out: Vec2;
  along: number;
  face: Face;
}

export interface Storey {
  floor: Floor;
  level: number;
  rooms: RoomInfo[];
  devices: Device[];
  /** Faces looking outdoors. */
  outside: Face[];
  doors: Door[];
  outlines: Vec2[][];
  area: number;
}

export interface House {
  storeys: Storey[];
  ground?: Storey;
  site: Site;
  /** Unit vector from the building towards the street. */
  street: Vec2;
  frontDoor?: Door;
  /** Corners of the plot, or an assumed margin round the building. */
  plot: Vec2[];
  plotKnown: boolean;
}

const DEVICE_RULES: [DeviceKind, RegExp][] = [
  ['stairs', /^stairs|staircase/],
  ['wc', /toilet|\bwc\b|water closet|commode/],
  ['shower', /shower/],
  ['bath', /bathtub|\bbath\b|jacuzzi/],
  ['sink', /kitchen\.sink|kitchen sink|sink counter|utility sink|laundry sink/],
  ['basin', /^sink|basin|washbasin|vanity/],
  ['waterHeater', /water heater|boiler|geyser|hot water cylinder/],
  ['towelRail', /towel\.rail|towel rail/],
  ['hob', /kitchen\.hob|\bhob\b|cooktop/],
  ['oven', /kitchen\.tall|\boven\b/],
  ['cooker', /stove|cooker(?! hood)|\brange\b/],
  ['hood', /^hood|cooker hood|extractor/],
  ['dishwasher', /dishwasher/],
  ['washer', /washing|washer|dryer/],
  ['fridge', /fridge|freezer|refrigerator/],
  ['fireplace', /fireplace|wood burner/],
  ['tv', /^tv(\.wall|\.retro)?$|television/],
  ['desk', /^desk($|\.(?!lamp|set))|office desk|workbench/],
  ['bed', /^bed|bunk/],
  ['sofa', /sofa|couch/],
  ['worktop', /kitchen\.(counter|island)|^cabinet$|counter|worktop/],
  ['table', /dining\.table|dining table/],
  ['tall', /wardrobe|bookshelf|bookcase|shelving|kitchen\.tall|pantry|rack/],
];

const PLUG_LAMP = /floor\.lamp|table\.lamp|desk\.lamp|floor lamp|table lamp|desk lamp/;

export function deviceKind(id: string, name: string, isLamp: boolean): DeviceKind | null {
  const text = `${id} ${name}`.toLowerCase();
  if (isLamp || /pendant|chandelier|downlight|sconce/.test(text)) return PLUG_LAMP.test(text) ? 'plugLamp' : 'lamp';
  // the id says what a catalog item is; a custom object only has its name
  for (const probe of [id.toLowerCase(), name.toLowerCase()]) for (const [kind, re] of DEVICE_RULES) if (probe && re.test(probe)) return kind;
  return null;
}

function readDevices(floor: Floor, customs: CustomObject[], materials: MaterialDef[]): Device[] {
  const found: Device[] = [];
  for (const item of floor.items) {
    const src = item.source;
    const def = src.kind === 'catalog' ? getCatalogItem(src.catalogItemId) : undefined;
    const custom = src.kind === 'custom' ? customs.find((o) => o.id === src.customObjectId) : undefined;
    const light = def?.fixture ?? (custom ? objectLight(custom, materials, item.materialOverrides) : null);
    const name = item.name ?? def?.name ?? custom?.name ?? '';
    const kind = deviceKind(def?.id ?? '', name, !!light);
    if (!kind) continue;
    const size = def ? itemDims(def, item) : { w: 0.6, d: 0.6 };
    const { position: p, rotationY, scale: s } = item.transform;
    const w = size.w * s.x;
    const d = size.d * s.z;
    const at = { x: p.x, y: p.z };
    const front = rotate({ x: 0, y: 1 }, rotationY);
    const mount = def?.mount ?? custom?.mount ?? 'floor';
    const y = itemElevation(item, floor, customs) - floor.elevation + (light ? light.pos[1] * s.y : 0);
    found.push({ id: item.id, kind, item, name, at, back: add(at, scale(front, -d / 2)), front, w, d, y, mount: mount as Device['mount'] });
  }
  return found;
}

const NAME_RULES: [RoomUse, RegExp][] = [
  ['garage', /garage|carport/],
  ['wc', /\bwc\b|cloak ?room|powder|toilet/],
  ['bathroom', /bath|shower|wash ?room|en.?suite/],
  ['utility', /utility|laundry|plant|boiler|technical|store ?room/],
  ['kitchen', /^kitchen|kitchenette|canteen/],
  ['bedroom', /bed|guest|nursery|master/],
  ['study', /study|office|work ?room|library|meeting|reception/],
  ['living', /living|lounge|family|sitting|den\b/],
  ['dining', /dining/],
  ['circulation', /hall(way)?$|entrance|corridor|landing|lobby|stairs|passage|foyer/],
  ['hall', /warehouse|sports hall|arena|hangar|factory|workshop|production|gym|auditorium|barn/],
];

function roomUse(name: string, area: number, devices: Device[], height: number): RoomUse {
  const has = (...k: DeviceKind[]) => devices.some((d) => k.includes(d.kind));
  const named = NAME_RULES.find(([, re]) => re.test(name.toLowerCase()))?.[0];
  if (area > 120 && (height > 3.6 || !named || named === 'circulation')) return 'hall';
  if (named) return named;
  if (has('bath', 'shower')) return 'bathroom';
  if (has('wc')) return area > 3.5 ? 'bathroom' : 'wc';
  if (has('bed')) return 'bedroom';
  if (has('sofa')) return 'living';
  if (has('sink', 'hob', 'cooker', 'oven')) return 'kitchen';
  if (has('desk')) return 'study';
  if (has('washer')) return 'utility';
  return area < 7 ? 'circulation' : area > 11 ? 'living' : 'other';
}

/** A point well inside the polygon: its centre, or for bent rooms the middle of the widest part. */
export function insidePoint(poly: Vec2[]): Vec2 {
  const b = boundsOf(poly);
  const gap = (p: Vec2) => Math.min(...poly.map((q, i) => dist(p, closestPointOnSegment(p, q, poly[(i + 1) % poly.length]).point)));
  const centre = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  if (pointInPolygon(centre, poly) && gap(centre) > Math.min(b.maxX - b.minX, b.maxY - b.minY) * 0.3) return centre;
  let best = centre;
  let bestGap = -1;
  const n = 14;
  for (let i = 1; i < n; i++)
    for (let j = 1; j < n; j++) {
      const p = { x: b.minX + ((b.maxX - b.minX) * i) / n, y: b.minY + ((b.maxY - b.minY) * j) / n };
      if (!pointInPolygon(p, poly)) continue;
      const g = gap(p) - dist(p, centre) * 0.05;
      if (g > bestGap) [best, bestGap] = [p, g];
    }
  return best;
}

function readStorey(floor: Floor, level: number, src: Source): Storey {
  const devices = readDevices(floor, src.customObjects, src.materials);
  // rooms are found a moment after a wall changes; don't depend on that having happened
  const shapes = floor.rooms.length
    ? floor.rooms.map((r) => ({ id: r.id, name: r.name, boundary: r.boundary, area: r.areaSqm }))
    : detectRooms(floor.walls).map((r, i) => ({ id: `room-${i}`, name: `Room ${i + 1}`, boundary: r.boundary, area: r.areaSqm }));
  const rooms: RoomInfo[] = shapes.filter((r) => r.boundary.length > 2).map((r) => {
    const inside = devices.filter((d) => pointInPolygon(d.at, r.boundary));
    const use = roomUse(r.name, r.area, inside, floor.height);
    const hasKitchen = use === 'kitchen' || inside.some((d) => ['sink', 'hob', 'cooker'].includes(d.kind));
    const wet = use === 'bathroom' || use === 'wc' || use === 'utility' || inside.some((d) => ['wc', 'bath', 'shower'].includes(d.kind));
    const room: RoomInfo = { ...r, use, hasKitchen, wet, centre: insidePoint(r.boundary), devices: inside, faces: [], doors: [] };
    inside.forEach((d) => (d.room = room));
    return room;
  });
  const outlines = floorOutlines(floor);

  const outside: Face[] = [];
  const asRooms = rooms.map((r) => ({ ...floor.rooms[0], id: r.id, boundary: r.boundary }));
  for (const wall of floor.walls) {
    const len = wallLength(wall);
    if (len < 0.05) continue;
    const dir = normalize(sub(wall.end, wall.start));
    for (const f of wallFaces({ walls: floor.walls, rooms: asRooms }, wall)) {
      const out = scale(perp(dir), f.side === 'left' ? 1 : -1);
      const room = rooms.find((r) => r.id === f.room?.id);
      const face: Face = {
        wall, side: f.side, room, dir, out, from: Math.max(0, f.from), to: Math.min(len, f.to),
        origin: add(wall.start, scale(out, wall.thickness / 2)), exterior: false,
      };
      if (room) room.faces.push(face);
      else outside.push(face);
    }
  }
  // a wall face is on the outside when the other side of the wall looks outdoors
  for (const room of rooms)
    for (const f of room.faces) f.exterior = outside.some((o) => o.wall === f.wall && o.side !== f.side && Math.min(o.to, f.to) - Math.max(o.from, f.from) > 0.1);

  const doors: Door[] = [];
  for (const o of floor.openings) {
    const wall = floor.walls.find((w) => w.id === o.hostWallId);
    if (!wall || o.kind === 'window') continue;
    const dir = normalize(sub(wall.end, wall.start));
    const door: Door = {
      opening: o, wall, at: add(wall.start, scale(dir, o.offset)),
      // hinges sit at the wall's start unless flipped
      handle: scale(dir, o.flipHinge ? -1 : 1),
      exterior: outside.some((f) => f.wall === wall && o.offset > f.from && o.offset < f.to),
    };
    doors.push(door);
    for (const r of rooms) if (r.faces.some((f) => f.wall === wall && o.offset > f.from - 0.05 && o.offset < f.to + 0.05)) r.doors.push(door);
  }
  return { floor, level, rooms, devices, outside, doors, outlines, area: rooms.reduce((s, r) => s + r.area, 0) };
}

export function readHouse(src: Source): House {
  const storeys = src.building.floors.map((f, i) => readStorey(f, i, src));
  const ground = storeys.find((s) => s.floor.walls.length >= 3);
  const doors = ground?.doors.filter((d) => d.exterior && d.opening.kind === 'door') ?? [];
  const frontDoor = doors.find((d) => forVisitors(doorStyle(d.opening)) && doorStyle(d.opening) !== 'glazed') ?? doors.find((d) => forVisitors(doorStyle(d.opening))) ?? doors[0];
  const outsideOf = (d: Door) => ground!.outside.find((f) => f.wall === d.wall && d.opening.offset > f.from && d.opening.offset < f.to)!.out;
  const facing = frontDoor ? outsideOf(frontDoor) : { x: 0, y: 1 };
  const street = Math.abs(facing.x) > Math.abs(facing.y) ? { x: Math.sign(facing.x), y: 0 } : { x: 0, y: Math.sign(facing.y) || 1 };
  return { storeys, ground, site: src.site, street, frontDoor, ...plotOf(src.site, storeys) };
}

/** The plot follows fences and garden zones; without any, 5 m round the building. */
function plotOf(site: Site, storeys: Storey[]): { plot: Vec2[]; plotKnown: boolean } {
  const marks = [...site.fences.flatMap((f) => f.points), ...site.zones.filter((z) => z.kind !== 'road').flatMap((z) => z.boundary)];
  const built = storeys.flatMap((s) => s.outlines.flat());
  const known = marks.length > 3;
  const all = [...marks, ...built];
  const b = boundsOf(all.length ? all : [{ x: 0, y: 0 }, { x: 10, y: 10 }]);
  const e = built.length ? boundsOf(built) : b;
  const m = built.length ? 3 : 1;
  const grow = known ? { minX: Math.min(b.minX, e.minX - m), minY: Math.min(b.minY, e.minY - m), maxX: Math.max(b.maxX, e.maxX + m), maxY: Math.max(b.maxY, e.maxY + m) } : { minX: b.minX - 5, minY: b.minY - 5, maxX: b.maxX + 5, maxY: b.maxY + 5 };
  return {
    plotKnown: known,
    plot: [{ x: grow.minX, y: grow.minY }, { x: grow.maxX, y: grow.minY }, { x: grow.maxX, y: grow.maxY }, { x: grow.minX, y: grow.maxY }],
  };
}

// ---------------------------------------------------------------------------
// Finding room on a wall
// ---------------------------------------------------------------------------

export interface PlaceOptions {
  height: number;
  /** Clear of the ends of the stretch. */
  corner?: number;
  /** Clear of door and window jambs. */
  jamb?: number;
  /** Points already on the walls that must keep their distance. */
  taken?: Taken[];
  gap?: number;
  /** Also behind wardrobes, fridges and baths. */
  behindFurniture?: boolean;
}

export interface Taken {
  at: Vec2;
  y: number;
}

const BLOCKERS: DeviceKind[] = ['tall', 'fridge', 'bath', 'shower', 'oven', 'fireplace', 'stairs'];

/** Is this place on a face free at the given height? */
export function isFree(face: Face, along: number, openings: Opening[], o: PlaceOptions): boolean {
  const corner = Math.min(o.corner ?? 0.1, (face.to - face.from) / 2 - 0.01);
  if (along < face.from + corner || along > face.to - corner || corner < 0) return false;
  const jamb = o.jamb ?? 0.12;
  for (const w of openings) {
    if (w.hostWallId !== face.wall.id || Math.abs(along - w.offset) > w.width / 2 + jamb) continue;
    if (o.height > w.sillHeight - 0.12 && o.height < w.sillHeight + w.height + 0.1) return false;
  }
  const at = add(face.origin, scale(face.dir, along));
  if (o.taken?.some((t) => Math.abs(t.y - o.height) < 0.3 && dist(t.at, at) < (o.gap ?? 0.18))) return false;
  if (!o.behindFurniture)
    for (const d of face.room?.devices ?? []) {
      if (!BLOCKERS.includes(d.kind)) continue;
      const local = rotate(sub(add(at, scale(face.out, 0.05)), d.at), -d.item.transform.rotationY);
      if (Math.abs(local.x) < d.w / 2 && Math.abs(local.y) < d.d / 2 + 0.12) return false;
    }
  return true;
}

export const spotOn = (face: Face, along: number): Spot => ({ face, along, out: face.out, at: add(face.origin, scale(face.dir, along)) });

/** All free places along these faces, a quarter metre apart. */
export function freeSpots(faces: Face[], openings: Opening[], o: PlaceOptions, step = 0.25): Spot[] {
  return faces.flatMap((f) => {
    const n = Math.max(1, Math.round((f.to - f.from) / step));
    return Array.from({ length: n + 1 }, (_, i) => f.from + ((f.to - f.from) * i) / n)
      .filter((a) => isFree(f, a, openings, o))
      .map((a) => spotOn(f, a));
  });
}

/** The free place nearest to where something is wanted. */
export function placeNear(faces: Face[], openings: Opening[], want: Vec2, o: PlaceOptions, within = Infinity): Spot | null {
  let best: Spot | null = null;
  let bestD = within;
  const offer = (s: Spot) => {
    const d = dist(s.at, want);
    if (d < bestD - 1e-6) [best, bestD] = [s, d];
  };
  for (const f of faces) {
    const along = dot(sub(want, f.origin), f.dir);
    if (isFree(f, along, openings, o)) offer(spotOn(f, along));
  }
  for (const s of freeSpots(faces, openings, o, 0.1)) offer(s);
  return best;
}

/** Plan rotation that turns a symbol's front (+y) towards `out`. */
export const facing = (out: Vec2): number => {
  const r = Math.atan2(-out.x, out.y);
  return Object.is(r, -0) ? 0 : r;
};
/** Is the point inside any outline of the storey, or within `margin` of it? */
export const underRoof = (s: Storey, p: Vec2, margin = 0): boolean => s.outlines.some((o) => pointInPolygon(p, margin ? offsetPolygon(o, margin) : o));
export const roomAt = (s: Storey, p: Vec2): RoomInfo | undefined => s.rooms.find((r) => pointInPolygon(p, r.boundary));
export const roofArea = (b: Building): number => b.floors.reduce((m, f) => Math.max(m, floorOutlines(f).reduce((s, o) => s + area(o), 0)), 0);

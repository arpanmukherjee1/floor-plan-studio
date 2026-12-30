import { add, dist, dot, normalize, scale, sub } from '../../geometry/vec';
import { pointInPolygon } from '../../geometry/roomFaces';
import { polygonCentroid } from '../../geometry/rooms';
import { boundsOf, edgeDistance, mainAngle } from '../../site/geometry/polygon';
import { rotate } from '../../geometry/vec';
import type { ServicePoint, Vec2 } from '../../types/model';
import type { CodeRules } from '../codes';
import { freeSpots, isFree, placeNear, roomAt, spotOn, underRoof, type Device, type Door, type House, type PlaceOptions, type RoomInfo, type Spot, type Storey } from '../house';
import { planOf, type PointSet } from './pointSet';

const HABITABLE = ['living', 'bedroom', 'study', 'dining'];

/** Points spread evenly over a room, no further apart than `spacing`, in the direction of its long side. */
export function ceilingGrid(poly: Vec2[], spacing: number): Vec2[] {
  const angle = mainAngle(poly);
  const local = poly.map((p) => rotate(p, -angle));
  const b = boundsOf(local);
  const nx = Math.max(1, Math.ceil((b.maxX - b.minX) / spacing - 0.05));
  const ny = Math.max(1, Math.ceil((b.maxY - b.minY) / spacing - 0.05));
  const out: Vec2[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const p = rotate({ x: b.minX + ((i + 0.5) * (b.maxX - b.minX)) / nx, y: b.minY + ((j + 0.5) * (b.maxY - b.minY)) / ny }, angle);
      if (pointInPolygon(p, poly)) out.push(p);
    }
  return out;
}

/** A place on the ceiling near `want`, clear of lamps, fans and the walls. */
export function ceilingSpot(room: RoomInfo, want: Vec2, set: PointSet, clear: number, top: number): Vec2 {
  const taken = set.taken.filter((t) => t.y > top - 1.2).map((t) => t.at);
  const good = (p: Vec2) => pointInPolygon(p, room.boundary) && edgeDistance(p, room.boundary) > 0.45 && taken.every((t) => dist(t, p) > clear);
  if (good(want)) return want;
  for (let r = 0.3; r < 6; r += 0.3)
    for (let i = 0; i < 16; i++) {
      const p = { x: want.x + Math.cos((i * Math.PI) / 8) * r, y: want.y + Math.sin((i * Math.PI) / 8) * r };
      if (good(p)) return p;
    }
  return want;
}

/** Consumer unit, meter, sockets, fixed appliances. */
export function power(house: House, set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const { openings } = storey.floor;
  const main = storey === (house.ground ?? house.storeys[0]);
  if (main) board(house, set, rules);
  for (const room of storey.rooms) {
    if (room.use === 'hall') hallPower(room, set);
    else roomSockets(room, set, rules);
    fixedAppliances(room, set, rules);
  }
  if (!main) return;

  const garden = storey.doors.find((d) => d.exterior && d !== house.frontDoor && d.opening.kind === 'door');
  if (garden && storey.rooms.every((r) => r.use !== 'hall')) {
    const spot = placeNear(storey.outside, openings, garden.at, { height: 0.6, jamb: 0.3, corner: 0.2 });
    if (spot) set.onWall('socketWP', spot, 0.6);
  }
  const drive = house.site.zones.find((z) => z.kind === 'driveway' && z.boundary.length > 2);
  const garage = storey.rooms.find((r) => r.use === 'garage');
  if (rules.ev && (drive || garage) && !set.of('evCharger').length) {
    const spot = garage
      ? placeNear(garage.faces, openings, garage.centre, { height: 1.1, corner: 0.4, taken: set.taken })
      : placeNear(storey.outside, openings, polygonCentroid(drive!.boundary), { height: 1.1, jamb: 0.4, corner: 0.4 });
    if (spot) set.onWall('evCharger', spot, 1.1);
  }
}

function board(house: House, set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const { openings } = storey.floor;
  const h = rules.heights.board;
  if (set.of('consumerUnit').length) return;
  if (!storey.rooms.length) {
    // no building: a feeder pillar beside the ground it serves
    const lamps = storey.devices.filter((d) => d.kind === 'lamp');
    if (!lamps.length) return;
    const b = boundsOf(lamps.map((l) => l.at));
    set.add('consumerUnit', { x: b.minX - 2, y: (b.minY + b.maxY) / 2 }, 1, { x: 1, y: 0 }, { label: 'Feeder pillar' });
    return;
  }
  const door = house.frontDoor?.at ?? storey.rooms[0].centre;
  const rank: Partial<Record<RoomInfo['use'], number>> = { utility: 0, garage: 1, circulation: 1, hall: 2, other: 3, living: 4, study: 5, dining: 5, kitchen: 6, bedroom: 9 };
  const dry = storey.rooms.filter((r) => r.use !== 'bathroom' && r.use !== 'wc');
  const near = (r: RoomInfo) => (rank[r.use] ?? 8) * 2 + Math.min(...r.boundary.map((p) => dist(p, door)));
  for (const room of [...(dry.length ? dry : storey.rooms)].sort((a, b) => near(a) - near(b))) {
    const spot = placeNear(room.faces, openings, door, { height: h, corner: 0.4, jamb: 0.35 });
    if (!spot) continue;
    set.onWall('consumerUnit', spot, h);
    const meter = placeNear(storey.outside, openings, spot.at, { height: 1.2, corner: 0.4, jamb: 0.3 });
    if (meter) {
      set.onWall('supplyIntake', meter, 1.2);
      if (rules.earthRod) set.add('earthRod', add(meter.at, add(scale(meter.out, 0.5), scale(meter.face.dir, 0.4))), -0.3, null);
    }
    return;
  }
}

function roomSockets(room: RoomInfo, set: PointSet, rules: CodeRules): void {
  const { openings } = set.storey.floor;
  const { sockets: rule, heights } = rules;
  const at = (height: number, more: Partial<PlaceOptions> = {}): PlaceOptions => ({ height, corner: rule.corner, taken: set.taken, gap: 0.4, ...more });
  if (room.use === 'bathroom' || room.use === 'wc') {
    const basin = room.devices.find((d) => d.kind === 'basin');
    if (rule.bathroom === 'basin' && basin) {
      const spot = placeNear(room.faces, openings, add(basin.back, scale({ x: basin.front.y, y: -basin.front.x }, basin.w / 2 + 0.15)), at(1.2, { corner: 0.1 }), 1);
      if (spot) set.onWall('socket1', spot, 1.2, { label: 'Shaver / dryer' });
    }
    return;
  }
  const own: Vec2[] = [];
  const put = (want: Vec2, height = heights.socket, within = Infinity) => {
    const spot = placeNear(room.faces, openings, want, at(height), within);
    if (!spot) return;
    set.onWall('socket2', spot, height);
    own.push(spot.at);
  };
  const beside = (d: Device, side: number, more = 0.2) => add(d.back, scale({ x: d.front.y, y: -d.front.x }, side * (d.w / 2 + more)));

  if (room.hasKitchen) worktopSockets(room, set, rules, own);
  for (const d of room.devices) {
    if (d.kind === 'tv') [-0.25, 0.25].forEach((s) => put(add(d.back, scale({ x: d.front.y, y: -d.front.x }, s * d.w)), heights.socket, 1.5));
    else if (d.kind === 'desk') put(beside(d, 1, -0.3), heights.socket, 1.5);
    else if (d.kind === 'bed') [-1, 1].forEach((s) => put(beside(d, s), heights.socket, 1.5));
  }
  const use = room.use in rule.min ? (room.use as keyof typeof rule.min) : 'other';
  // the kitchen part of an open-plan room has its worktop sockets already
  const open = room.hasKitchen && room.use !== 'kitchen';
  const wanted = Math.min(14, Math.max(rule.min[use], Math.ceil((room.area * (open ? 0.7 : 1)) / rule.areaPerSocket)));
  const count = room.use === 'kitchen' ? Math.max(own.length, 2) : wanted;
  for (let guard = 0; guard < 40; guard++) {
    const spots = freeSpots(room.faces, openings, at(heights.socket));
    const gap = (s: Spot) => (own.length ? Math.min(...own.map((o) => dist(o, s.at))) : s.along + 1);
    const far = spots.reduce<Spot | null>((best, s) => (!best || gap(s) > gap(best) + 1e-6 ? s : best), null);
    if (!far) break;
    const needed = rule.reach ? own.length < count || gap(far) > rule.reach : own.length < count;
    if (!needed || gap(far) < 0.8) break;
    set.onWall('socket2', far, heights.socket);
    own.push(far.at);
  }
}

function worktopSockets(room: RoomInfo, set: PointSet, rules: CodeRules, own: Vec2[]): void {
  const { openings } = set.storey.floor;
  const height = rules.heights.worktop;
  const tops = room.devices.filter((d) => ['worktop', 'sink', 'hob', 'cooker'].includes(d.kind));
  const avoid = room.devices.filter((d) => ['sink', 'hob', 'cooker'].includes(d.kind));
  const o: PlaceOptions = { height, corner: 0.15, jamb: 0.1 };
  let placed = 0;
  // over a worktop: its back edge touches the wall here
  const over = freeSpots(room.faces, openings, o, 0.1).filter((s) =>
    tops.some((d) => dist(d.back, s.at) < d.w / 2 + 0.05 && Math.abs(dot(sub(s.at, d.back), d.front)) < 0.2 && dot(s.out, d.front) > 0.9));
  for (const s of over) {
    if (avoid.some((d) => dist(d.back, s.at) < 0.3 + (d.kind === 'sink' ? 0.05 : d.w / 4))) continue;
    if (own.some((p) => dist(p, s.at) < rules.sockets.worktopSpacing - 0.25) || placed >= 6) continue;
    set.onWall('socket2', s, height, { label: 'Worktop' });
    own.push(s.at);
    placed++;
  }
  if (!placed && room.use === 'kitchen')
    for (let i = 0; i < 3; i++) {
      const spots = freeSpots(room.faces, openings, { ...o, taken: set.taken, gap: 0.8, corner: 0.4 });
      const gap = (s: Spot) => Math.min(9, ...own.map((p) => dist(p, s.at)));
      const best = spots.reduce<Spot | null>((b, s) => (!b || gap(s) > gap(b) + 1e-6 ? s : b), null);
      if (!best) return;
      set.onWall('socket2', best, height, { label: 'Worktop' });
      own.push(best.at);
    }
}

const FIXED: Partial<Record<Device['kind'], { kind: string; load: number; label: string; height?: number }>> = {
  cooker: { kind: 'cookerOutlet', load: 9000, label: 'Cooker' },
  hob: { kind: 'cookerOutlet', load: 7200, label: 'Hob' },
  oven: { kind: 'cookerOutlet', load: 3000, label: 'Oven' },
  dishwasher: { kind: 'socket1', load: 2000, label: 'Dishwasher' },
  washer: { kind: 'socket1', load: 2200, label: 'Washing machine' },
  fridge: { kind: 'socket1', load: 150, label: 'Fridge' },
  hood: { kind: 'spur', load: 150, label: 'Hood', height: 2.1 },
  towelRail: { kind: 'spur', load: 150, label: 'Towel rail' },
};

function fixedAppliances(room: RoomInfo, set: PointSet, rules: CodeRules): void {
  const { openings } = set.storey.floor;
  const behind = (want: Vec2, height: number): Spot | null =>
    placeNear(room.faces, openings, want, { height, corner: 0.05, jamb: 0.05, taken: set.taken, gap: 0.12, behindFurniture: true }, 1.2);
  for (const d of room.devices) {
    const f = FIXED[d.kind];
    if (!f || (rules.gasHob && (d.kind === 'hob' || d.kind === 'cooker'))) continue;
    // the electric towel rail only where radiators don't heat it
    if (d.kind === 'towelRail' && rules.heat.emitters) continue;
    const height = f.height ?? rules.heights.socket;
    const spot = behind(d.back, height);
    if (spot) set.onWall(f.kind, spot, height, { itemId: d.id, load: f.load, label: f.label });
    else set.add(f.kind, d.at, 0.1, d.front, { itemId: d.id, load: f.load, label: f.label });
  }
  if (rules.air.aircon && ['bedroom', 'living', 'study'].includes(room.use)) {
    const outer = room.faces.filter((f) => f.exterior);
    const spot = placeNear(outer.length ? outer : room.faces, openings, room.centre, { height: 2.3, corner: 0.5, taken: set.taken, gap: 0.5 });
    if (spot) set.onWall('acOutlet', spot, 2.3);
  }
  if (rules.air.fans && [...HABITABLE, 'kitchen'].includes(room.use)) {
    const top = set.storey.floor.height;
    const at = room.area > 24 ? ceilingGrid(room.boundary, 4.2) : [room.centre];
    for (const p of at) set.add('ceilingFan', ceilingSpot(room, p, set, 0.8, top), top, null);
  }
}

function hallPower(room: RoomInfo, set: PointSet): void {
  const { openings } = set.storey.floor;
  let n = 0;
  for (const f of room.faces) {
    const count = Math.max(1, Math.round((f.to - f.from) / 10));
    if (f.to - f.from < 2) continue;
    for (let i = 0; i < count; i++) {
      const spot = placeNear([f], openings, spotOn(f, f.from + ((i + 0.5) * (f.to - f.from)) / count).at, { height: 1.2, corner: 0.5, jamb: 0.5, taken: set.taken, gap: 0.6 });
      if (!spot) continue;
      set.onWall('socket2', spot, 1.2);
      if (n++ % 2) continue;
      const cee = placeNear([f], openings, add(spot.at, scale(f.dir, 0.6)), { height: 1.2, corner: 0.5, jamb: 0.4, taken: set.taken, gap: 0.4 });
      if (cee) set.onWall('socketCee', cee, 1.2);
    }
  }
  for (const d of room.doors) {
    if (d.opening.width < 2.4 || d.opening.height < 2.4) continue;
    const h = Math.min(d.opening.height, set.storey.floor.height - 0.3);
    const spot = placeNear(room.faces.filter((f) => f.wall === d.wall), openings, add(d.at, scale(d.handle, d.opening.width / 2 + 0.3)), { height: h, taken: set.taken });
    if (spot) set.onWall('doorMotor', spot, h);
  }
}

/** Light points follow the lamps that were placed; rooms without any get one, halls a grid. */
export function lighting(house: House, set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const top = storey.floor.height;
  for (const d of storey.devices) {
    if (d.kind !== 'lamp') continue;
    const inside = !!d.room || underRoof(storey, d.at);
    const more = { itemId: d.id };
    if (d.mount === 'wall') {
      const face = nearestFace(d.room?.faces ?? storey.outside, d.back);
      if (face) set.onWall(inside ? 'wallLamp' : 'outdoorLamp', face, d.y, more);
      else set.add('wallLamp', d.at, d.y, d.front, more);
    } else if (!inside) set.add('mastLight', d.at, Math.max(d.y, 0.3), null, { ...more, load: d.y > 6 ? 1200 : 60 });
    else if (d.mount !== 'ceiling') continue;
    else {
      const text = d.name.toLowerCase();
      const kind = /downlight|spot/.test(text) ? 'downlight' : /linear|track/.test(text) ? 'linearLamp' : /high.?bay|industrial/.test(text) && top > 4 ? 'highBay' : 'lamp';
      set.add(kind, d.at, top, d.front, more);
    }
  }
  const bearing = ['lamp', 'downlight', 'linearLamp', 'highBay'];
  for (const room of storey.rooms) {
    const has = set.of(...bearing, 'wallLamp').some((p) => pointInPolygon(planOf(p), room.boundary));
    if (room.use === 'hall') {
      if (!set.of(...bearing).some((p) => pointInPolygon(planOf(p), room.boundary)))
        for (const p of ceilingGrid(room.boundary, Math.max(4, Math.min(8, top * 1.1)))) set.add(top > 4 ? 'highBay' : 'linearLamp', p, top, null, top > 4 ? { load: top > 7 ? 200 : 150 } : {});
    } else if (!has) for (const p of room.area > 20 ? ceilingGrid(room.boundary, 4) : [room.centre]) set.add('lamp', p, top, null);
    switches(room, set, rules);
  }
  for (const d of storey.doors) {
    if (!d.exterior || storey !== house.ground || (d.opening.kind !== 'door' && d.opening.width < 2)) continue;
    const spot = placeNear(storey.outside, storey.floor.openings, add(d.at, scale(d.handle, d.opening.width / 2 + 0.25)), { height: 2.2, corner: 0.1, taken: set.taken, gap: 0.6 }, 2.5);
    if (spot && !set.of('outdoorLamp').some((p) => dist(planOf(p), spot.at) < 1.5)) set.onWall('outdoorLamp', spot, 2.2);
  }
}

const nearestFace = (faces: Storey['outside'], at: Vec2): Spot | null => placeNear(faces, [], at, { height: 0, corner: 0, behindFurniture: true }, 0.6);

/** On the handle side of the door, inside the room, unless the code wants bathroom switches outside. */
function switches(room: RoomInfo, set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const h = rules.heights.switch;
  const place = (door: Door, faces: RoomInfo['faces']): Spot | null => {
    const own = faces.filter((f) => f.wall === door.wall);
    for (const side of [1, -1]) {
      for (const gap of [0.16, 0.24]) {
        const want = add(door.at, scale(door.handle, side * (door.opening.width / 2 + gap)));
        for (const f of own) {
          const along = dot(sub(want, f.origin), f.dir);
          if (isFree(f, along, storey.floor.openings, { height: h, corner: 0.06, jamb: 0.05, taken: set.taken, gap: 0.12, behindFurniture: side === 1 })) return spotOn(f, along);
        }
      }
    }
    return placeNear(faces, storey.floor.openings, door.at, { height: h, corner: 0.08, jamb: 0.1, taken: set.taken, gap: 0.12 }, 2.5);
  };
  let doors = room.doors.length ? [...room.doors] : [];
  if (!doors.length) {
    const spot = placeNear(room.faces, storey.floor.openings, room.centre, { height: h, taken: set.taken });
    if (spot) set.onWall('switch1', spot, h, { label: room.name });
    return;
  }
  // the way in from the rest of the building comes first
  doors.sort((a, b) => weight(a) - weight(b));
  const big = room.area > 14 || room.use === 'circulation' || room.use === 'hall';
  if (big && doors.length > 1) {
    const far = doors.slice(1).reduce((x, y) => (dist(y.at, doors[0].at) > dist(x.at, doors[0].at) ? y : x));
    doors = dist(far.at, doors[0].at) > 3 ? [doors[0], far] : [doors[0]];
  } else doors = [doors[0]];
  for (const door of doors) {
    const wet = room.use === 'bathroom' || room.devices.some((d) => d.kind === 'bath' || d.kind === 'shower');
    const other = wet && rules.switches.bathroom === 'outside' ? storey.rooms.find((r) => r !== room && r.doors.includes(door)) : undefined;
    const spot = (other && place(door, other.faces)) ?? place(door, room.faces);
    if (spot) set.onWall(doors.length > 1 ? 'switch2' : 'switch1', spot, h, { label: room.name });
  }
}
const weight = (d: Door): number => (d.exterior ? 1 : 0) + (d.opening.style === 'sliding' ? 2 : 0) + (d.opening.width > 2 ? 2 : 0);

/** The room a switch works: named in its label, the nearest one when names repeat. */
export function switchedRoom(storey: Storey, p: ServicePoint): RoomInfo | undefined {
  const at = planOf(p);
  const named = storey.rooms.filter((r) => r.name === p.label);
  const near = (r: RoomInfo) => edgeDistance(at, r.boundary);
  return named.sort((a, b) => near(a) - near(b))[0] ?? roomAt(storey, add(at, scale({ x: -Math.sin(p.rotationY), y: Math.cos(p.rotationY) }, 0.1)));
}

export function data(house: House, set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const { openings } = storey.floor;
  const h = rules.heights.data;
  const main = storey === (house.ground ?? house.storeys[0]);
  const o = (): PlaceOptions => ({ height: h, corner: 0.2, taken: set.taken, gap: 0.16 });
  if (main && storey.rooms.length && !set.of('dataHub').length) {
    const board = set.of('consumerUnit')[0];
    const room = (board && storey.rooms.find((r) => r.faces.some((f) => f.wall.id === board.wallId && pointInPolygon(add(planOf(board), scale(f.out, 0.1)), r.boundary)))) ?? storey.rooms[0];
    const spot = placeNear(room.faces, openings, board ? planOf(board) : room.centre, o());
    if (spot) set.onWall('dataHub', spot, h);
  }
  for (const room of storey.rooms) {
    if (room.use === 'hall') {
      for (const p of ceilingGrid(room.boundary, 25)) set.add('accessPoint', ceilingSpot(room, p, set, 1, storey.floor.height), storey.floor.height, null);
      continue;
    }
    if (!HABITABLE.includes(room.use)) continue;
    const tv = room.devices.find((d) => d.kind === 'tv');
    const desks = room.devices.filter((d) => d.kind === 'desk');
    const put = (kind: string, want: Vec2) => {
      const spot = placeNear(room.faces, openings, want, o());
      if (spot) set.onWall(kind, spot, h);
    };
    if (tv) put('tvSocket', tv.back);
    for (const d of desks.slice(0, 12)) put('dataSocket', d.back);
    if (!tv && !desks.length) put('dataSocket', set.of('socket2').map(planOf).filter((p) => pointInPolygon(add(p, scale(normalize(sub(room.centre, p)), 0.2)), room.boundary))[0] ?? room.centre);
  }
  if (storey.area > 110 && storey.rooms.every((r) => r.use !== 'hall')) {
    const r = [...storey.rooms].sort((a, b) => b.area - a.area)[0];
    set.add('accessPoint', ceilingSpot(r, r.centre, set, 0.8, storey.floor.height), storey.floor.height, null);
  }
}

export function fire(set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const top = storey.floor.height;
  const smoke = (room: RoomInfo, want: Vec2) => set.add('smokeAlarm', ceilingSpot(room, want, set, 0.5, top), top, null);
  for (const room of storey.rooms) {
    if (room.use === 'hall') {
      for (const p of ceilingGrid(room.boundary, rules.alarmSpacing)) set.add('smokeAlarm', ceilingSpot(room, p, set, 0.6, top), top, null);
      for (const d of room.doors.filter((x) => x.exterior)) {
        const near = (kind: string, height: number, gap: number) => {
          const spot = placeNear(room.faces, storey.floor.openings, add(d.at, scale(d.handle, d.opening.width / 2 + gap)), { height, corner: 0.2, taken: set.taken, gap: 0.3 }, 6);
          if (spot) set.onWall(kind, spot, height);
        };
        near('callPoint', 1.2, 0.5);
        near('extinguisher', 1, 0.95);
        const face = room.faces.find((f) => f.wall === d.wall);
        const over = Math.min(top - 0.2, d.opening.height + 0.25);
        if (face) set.onWall('emergencyLight', spotOn(face, dot(sub(d.at, face.origin), face.dir)), over);
      }
      continue;
    }
    if (room.hasKitchen) {
      const hob = room.devices.find((d) => ['hob', 'cooker'].includes(d.kind));
      const want = hob ? add(hob.at, scale(hob.front, 1.2)) : room.centre;
      set.add('heatAlarm', ceilingSpot(room, room.use === 'kitchen' && !hob ? room.centre : want, set, 0.5, top), top, null);
    }
    if (room.use === 'circulation') for (const p of ceilingGrid(room.boundary, 7.5)) smoke(room, p);
    else if (room.use === 'living' || (rules.alarmInBedrooms && room.use === 'bedroom')) smoke(room, room.use === 'living' ? sleepingSide(storey, room) : room.centre);
  }
  if (storey.rooms.length && !set.of('smokeAlarm').length) {
    const dry = storey.rooms.filter((r) => !r.wet && r.use !== 'kitchen');
    const room = [...(dry.length ? dry : storey.rooms)].sort((a, b) => b.doors.length - a.doors.length || b.area - a.area)[0];
    smoke(room, room.centre);
  }
}

/** Between the living space and the bedroom doors when no corridor separates them. */
function sleepingSide(storey: Storey, room: RoomInfo): Vec2 {
  const shared = storey.rooms.filter((r) => r.use === 'bedroom').flatMap((r) => r.doors).find((d) => room.doors.includes(d));
  if (!shared) return room.centre;
  return add(shared.at, scale(normalize(sub(room.centre, shared.at)), 1.6));
}

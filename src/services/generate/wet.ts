import { add, closestPointOnSegment, dist, dot, normalize, scale, sub } from '../../geometry/vec';
import { pointInPolygon } from '../../geometry/roomFaces';
import { area, boundsOf, edgeDistance, orient } from '../../site/geometry/polygon';
import type { Id, ServicePoint, Vec2 } from '../../types/model';
import type { CodeRules } from '../codes';
import { placeNear, spotOn, underRoof, type Device, type DeviceKind, type Face, type House, type PlaceOptions, type RoomInfo, type Spot, type Storey } from '../house';
import { drainTree, ringCorners, usedNodes } from './drains';
import { ceilingGrid } from './electric';
import { planOf, type PointSet } from './pointSet';

export interface Fixture {
  cold?: number; // height of the outlet above the floor
  hot?: number;
  waste: number;
  /** Pipe size, a key of CodeRules.waste. */
  size: 'basin' | 'sink' | 'bath' | 'shower' | 'washer' | 'wc';
  /** Loading units for supply (EN 806) and discharge units for waste (EN 12056), l/s. */
  units: number;
  discharge: number;
}

export const FIXTURES: Partial<Record<DeviceKind, Fixture>> = {
  sink: { cold: 0.55, hot: 0.55, waste: 0.45, size: 'sink', units: 2, discharge: 0.8 },
  basin: { cold: 0.55, hot: 0.55, waste: 0.5, size: 'basin', units: 1, discharge: 0.5 },
  bath: { cold: 0.6, hot: 0.6, waste: 0.1, size: 'bath', units: 4, discharge: 0.8 },
  shower: { cold: 1.1, hot: 1.1, waste: -0.05, size: 'shower', units: 2, discharge: 0.6 },
  wc: { cold: 0.2, waste: 0.18, size: 'wc', units: 1, discharge: 2 },
  washer: { cold: 0.6, waste: 0.6, size: 'washer', units: 2, discharge: 0.8 },
  dishwasher: { cold: 0.5, waste: 0.5, size: 'washer', units: 2, discharge: 0.8 },
};

/** Where a pipe meets the item: on the wall behind it, or at its foot when it stands free. */
function fixtureSpot(d: Device, side: number): { at: Vec2; out: Vec2; wallId?: Id } {
  const right = { x: d.front.y, y: -d.front.x };
  const want = add(d.back, scale(right, side));
  let best: { at: Vec2; out: Vec2; wallId?: Id } = { at: add(want, scale(d.front, Math.min(0.1, d.d / 4))), out: d.front };
  let reach = 0.45;
  for (const f of d.room?.faces ?? []) {
    const along = Math.min(f.to - 0.05, Math.max(f.from + 0.05, dot(sub(want, f.origin), f.dir)));
    const s = spotOn(f, along);
    if (dist(s.at, want) < reach) [best, reach] = [{ at: s.at, out: f.out, wallId: f.wall.id }, dist(s.at, want)];
  }
  return best;
}

/** Tap and waste of every fitting in the storey. */
export function fixtures(set: PointSet, rules: CodeRules): void {
  for (const d of set.storey.devices) {
    const f = FIXTURES[d.kind];
    if (!f) continue;
    const put = (kind: string, side: number, y: number, load: number) => {
      const s = fixtureSpot(d, side);
      set.add(kind, s.at, y, s.out, { ...(s.wallId && { wallId: s.wallId }), itemId: d.id, load, label: d.name });
    };
    if (f.cold !== undefined) put('coldTap', d.kind === 'wc' ? 0.16 : 0.08, f.cold, f.units);
    if (f.hot !== undefined) put('hotTap', -0.08, f.hot, f.units);
    put(d.kind === 'wc' ? 'wcPan' : 'waste', 0, f.waste, f.discharge);
  }
  if (!rules.waste.floorDrains) return;
  for (const room of set.storey.rooms) {
    if (!room.wet || room.use === 'garage') continue;
    const by = room.devices.find((d) => d.kind === 'shower') ?? room.devices.find((d) => d.kind === 'wc');
    const corners = insideCorners(room, 0.3);
    const at = corners.sort((a, b) => dist(a, by?.at ?? room.centre) - dist(b, by?.at ?? room.centre))[0];
    if (at) set.add('floorDrain', at, 0, null, { load: 0.8, label: 'Floor trap' });
  }
}

/** Points inside a room near its corners, `gap` off both walls. */
function insideCorners(room: RoomInfo, gap: number): Vec2[] {
  const p = room.boundary;
  return p.flatMap((v, i) => {
    const a = normalize(sub(p[(i + p.length - 1) % p.length], v));
    const b = normalize(sub(p[(i + 1) % p.length], v));
    const thick = Math.max(...room.faces.filter((f) => dist(closestPointOnSegment(v, f.wall.start, f.wall.end).point, v) < 0.05).map((f) => f.wall.thickness), 0.1) / 2;
    const q = add(v, scale(add(a, b), thick + gap));
    return Math.abs(dot(a, b)) < 0.8 && pointInPolygon(q, p) ? [q] : [];
  });
}

export const FOUL_RING = 1;
export const RAIN_RING = 1.9;

/** Soil stacks that run straight through every storey, gullies for sinks on their own, chambers and the sewer connection. */
export function drainage(house: House, sets: PointSet[], rules: CodeRules): void {
  const ground = sets.find((s) => s.storey === house.ground);
  if (!ground) return;
  const base = ground.storey.level;
  const wastes = sets.flatMap((set) => set.of('waste', 'wcPan', 'floorDrain').map((p) => ({ p, set, at: planOf(p), wc: p.kind === 'wcPan' })));
  if (!wastes.length) return;
  wastes.sort((a, b) => Number(b.wc) - Number(a.wc) || a.set.storey.level - b.set.storey.level);
  const groups: { seed: Vec2; list: typeof wastes }[] = [];
  for (const w of wastes) {
    const g = groups.filter((x) => dist(x.seed, w.at) < (w.wc ? 3 : rules.waste.reach)).sort((a, b) => dist(a.seed, w.at) - dist(b.seed, w.at))[0];
    if (g) g.list.push(w);
    else groups.push({ seed: w.at, list: [w] });
  }
  for (const g of groups) {
    const outer = placeNear(ground.storey.outside, ground.storey.floor.openings, g.seed, { height: 0, corner: 0.2, jamb: 0.3 }, 4);
    const simple = g.list.every((w) => !w.wc && w.set.storey.level === base);
    if (simple && outer) {
      if (!ground.of('gully').some((p) => dist(planOf(p), outer.at) < 2)) ground.add('gully', add(outer.at, scale(outer.out, 0.3)), -0.05, null);
      continue;
    }
    if (sets.some((s) => s.of('soilStack').some((p) => dist(planOf(p), g.seed) < rules.waste.reach && !p.auto))) continue;
    const at = stackPosition(house, sets, g.list.map((w) => ({ at: w.at, wc: w.wc, set: w.set })));
    const top = Math.max(...g.list.map((w) => w.set.storey.level));
    sets.forEach((s) => s.storey.level >= base && (s.storey.level <= top || s.storey.floor.walls.length > 2) && s.add('soilStack', at, 0, null, { label: `SVP${ground.of('soilStack').length + (s === ground ? 1 : 0)}` }));
  }
  if (!ground.storey.outlines.length) return;
  const starts = ground.of('soilStack', 'gully').map(planOf);
  // the sewer lies in the street, reached on the side of the building where most of it comes together
  const mid = scale(starts.reduce(add, { x: 0, y: 0 }), 1 / starts.length);
  if (!ground.of('sewer').length) ground.add('sewer', streetPoint(house, mid, FOUL_RING), -1, house.street);
  chambers(ground, 'manhole', starts, planOf(ground.of('sewer')[0]), FOUL_RING, rules.waste.chamberSpacing, 'MH');
}

/** On the plot's street edge, in line with the ring corner nearest to `from`, clear of the house. */
function streetPoint(house: House, from: Vec2, ring: number): Vec2 {
  const along = { x: -house.street.y, y: house.street.x };
  const edge = Math.max(...house.plot.map((p) => dot(p, house.street)));
  const corners = house.ground!.outlines.flatMap((o) => ringCorners(o, ring, Infinity));
  const front = Math.max(...corners.map((p) => dot(p, house.street)));
  const near = corners.filter((p) => dot(p, house.street) > front - 0.5).sort((a, b) => dist(a, from) - dist(b, from))[0];
  return add(scale(house.street, edge), scale(along, dot(near, along)));
}

/** One chamber outside each start, and the ring corners the drain passes on its way to `root`. */
function chambers(ground: PointSet, kind: string, starts: Vec2[], root: Vec2, ring: number, spacing: number, tag: string): void {
  const { outlines } = ground.storey;
  if (ground.of(kind).length) return; // moved by hand: they stay as they are
  const own: Vec2[] = [];
  for (const s of starts) {
    const face = placeNear(ground.storey.outside, [], s, { height: 0, corner: 0, behindFurniture: true });
    if (!face) continue;
    const at = add(face.at, scale(face.out, ring));
    if (!own.some((o) => dist(o, at) < 2.5)) own.push(at);
  }
  const corners = outlines.flatMap((o) => ringCorners(o, ring, spacing)).filter((c) => !outlines.some((o) => pointInPolygon(c, o)));
  const nodes = [root, ...own, ...corners.filter((c) => own.every((o) => dist(o, c) > 0.8))];
  const next = drainTree(nodes, outlines, spacing);
  [...usedNodes(next, own.length)].filter((i) => i > 0).sort((a, b) => a - b)
    .forEach((i, n) => ground.add(kind, nodes[i], -0.05, null, { label: `${tag}${n + 1}` }));
}

/** Beside a WC or in a corner of a wet room, where every storey below also has a wall to box it in. */
function stackPosition(house: House, sets: PointSet[], list: { at: Vec2; wc: boolean; set: PointSet }[]): Vec2 {
  const wet = list.flatMap((w) => w.set.storey.rooms.filter((r) => pointInPolygon(add(w.at, { x: 0.001, y: 0.001 }), r.boundary) || edgeDistance(w.at, r.boundary) < 0.4));
  const corners = [...new Set(wet)].flatMap((r) => insideCorners(r, 0.12));
  const beside = list.filter((w) => w.wc).flatMap((w) => {
    const spot = placeNear(w.set.storey.rooms.flatMap((r) => r.faces), [], w.at, { height: 0, corner: 0, behindFurniture: true }, 0.6);
    return spot ? [-0.4, 0.4].map((k) => add(add(spot.at, scale(spot.face.dir, k)), scale(spot.out, 0.12))) : [];
  });
  const candidates = [...corners, ...beside, ...(corners.length + beside.length ? [] : [list[0].at])];
  const cost = (p: Vec2): number => {
    let c = list.reduce((s, w) => s + dist(p, w.at) * (w.wc ? 3 : 1), 0);
    for (const { storey } of sets) {
      if (storey.level < (house.ground?.level ?? 0) || !storey.rooms.length) continue;
      const wall = Math.min(...storey.floor.walls.map((w) => dist(closestPointOnSegment(p, w.start, w.end).point, p) - w.thickness / 2), 9);
      if (wall > 0.4 || !underRoof(storey, p)) c += 6;
      for (const d of storey.devices) if (d.kind !== 'lamp' && Math.abs(dot(sub(p, d.at), d.front)) < d.d / 2 && Math.abs(dot(sub(p, d.at), { x: d.front.y, y: -d.front.x })) < d.w / 2) c += 2;
      for (const o of storey.floor.openings) {
        const w = storey.floor.walls.find((x) => x.id === o.hostWallId);
        if (w && dist(p, add(w.start, scale(normalize(sub(w.end, w.start)), o.offset))) < o.width / 2 + 0.15) c += 4;
      }
    }
    return c;
  };
  return candidates.reduce((best, p) => (cost(p) < cost(best) - 1e-6 ? p : best));
}

/** Where the mains come in, the heater and the tank. */
export function water(house: House, sets: PointSet[], rules: CodeRules): void {
  const ground = sets.find((s) => s.storey === house.ground);
  if (!ground || !sets.some((s) => s.of('coldTap').length)) return;
  const { storey } = ground;
  const openings = storey.floor.openings;
  const taps = sets.flatMap((s) => s.of('coldTap').map(planOf));
  const centre = scale(taps.reduce(add, { x: 0, y: 0 }), 1 / taps.length);
  if (!ground.of('waterEntry').length) {
    const facing = storey.outside.filter((f) => dot(f.out, house.street) > 0.9);
    const spot = placeNear(facing.length ? facing : storey.outside, openings, centre, { height: 0.2, corner: 0.5, jamb: 0.35 });
    if (spot) ground.add('waterEntry', sub(spot.at, scale(spot.out, spot.face.wall.thickness + 0.1)), 0.2, scale(spot.out, -1), { label: 'Mains, stop valve' });
  }
  const kitchen = storey.rooms.find((r) => r.hasKitchen);
  const door = storey.doors.find((d) => d.exterior && d !== house.frontDoor);
  const tap = placeNear(storey.outside, openings, door?.at ?? kitchen?.centre ?? centre, { height: 0.6, corner: 0.3, jamb: 0.6, taken: ground.taken, gap: 0.5 });
  if (tap && storey.rooms.every((r) => r.use !== 'hall')) ground.onWall('outsideTap', tap, 0.6, { load: 2, label: 'Garden tap' });

  if (rules.water.hotAtFixture) {
    for (const set of sets)
      for (const room of set.storey.rooms) {
        const bath = room.devices.find((d) => ['shower', 'bath'].includes(d.kind)) ?? room.devices.find((d) => d.kind === 'basin');
        if (!bath || !(room.use === 'bathroom' || room.wet)) continue;
        const spot = placeNear(room.faces, set.storey.floor.openings, bath.back, { height: 2, corner: 0.3, jamb: 0.2, taken: set.taken, gap: 0.3, behindFurniture: true });
        if (spot) heater(set, spot, 2, 2000, 'Geyser 15 l');
      }
    const top = [...sets].reverse().find((s) => s.storey.rooms.length);
    const entry = ground.of('waterEntry')[0];
    if (rules.water.roofTank && top && entry) top.add('waterTank', planOf(entry), top.storey.floor.height + 0.6, null, { label: 'Overhead tank' });
  } else if (sets.some((s) => s.of('hotTap').length) && !sets.some((s) => s.of('waterHeater').length)) {
    const own = sets.flatMap((s) => s.storey.devices.filter((d) => d.kind === 'waterHeater').map((d) => ({ s, d })))[0];
    if (own) {
      const f = fixtureSpot(own.d, 0);
      own.s.add('waterHeater', f.at, 1.2, f.out, { itemId: own.d.id, wallId: f.wallId, load: 3000, label: own.d.name });
      supply(own.s, f.at, f.out, 1.5, 3000);
    } else {
      const hot = sets.flatMap((s) => s.of('hotTap').map(planOf));
      const spot = plantSpot(ground, scale(hot.reduce(add, { x: 0, y: 0 }), 1 / hot.length));
      if (spot) heater(ground, spot, 1.2, 3000, 'Hot water cylinder');
    }
  }
}

const PLANT: RoomInfo['use'][] = ['utility', 'garage', 'other', 'circulation', 'bathroom', 'wc', 'kitchen', 'living', 'study', 'bedroom', 'hall'];

/** A stretch of wall with nothing in front of it, in the room that suits plant best. */
function plantSpot(set: PointSet, want: Vec2): Spot | null {
  const { storey } = set;
  const rooms = storey.rooms.map((room) => ({ room, rank: PLANT.indexOf(room.use) * 1.5 + dist(room.centre, want) * 0.4 })).sort((a, b) => a.rank - b.rank);
  for (const { room } of rooms) {
    const clear = room.faces.flatMap((f) => split(f, room.devices.filter((d) => !['lamp', 'plugLamp'].includes(d.kind))));
    const o: PlaceOptions = { height: 1.2, corner: 0.35, jamb: 0.4, taken: set.taken, gap: 0.45 };
    const spot = placeNear(clear, storey.floor.openings, want, o);
    if (spot) return spot;
  }
  return null;
}

/** The parts of a face with no furniture within 0.7 m in front. */
function split(face: Face, devices: Device[]): Face[] {
  let parts: [number, number][] = [[face.from, face.to]];
  for (const d of devices) {
    const gap = Math.abs(dot(sub(d.at, face.origin), face.out));
    const flat = Math.abs(dot(d.front, face.out)) > 0.7;
    if (gap > (flat ? d.d : d.w) / 2 + 0.7) continue;
    const half = (flat ? d.w : d.d) / 2;
    const at = dot(sub(d.at, face.origin), face.dir);
    parts = parts.flatMap(([a, b]) => [[a, Math.min(b, at - half)], [Math.max(a, at + half), b]] as [number, number][]).filter(([a, b]) => b - a > 0.7);
  }
  return parts.map(([from, to]) => ({ ...face, from, to }));
}

function heater(set: PointSet, spot: Spot, y: number, load: number, label: string): void {
  set.onWall('waterHeater', spot, y, { load, label });
  supply(set, add(spot.at, scale(spot.face.dir, 0.3)), spot.out, y, load);
}
const supply = (set: PointSet, at: Vec2, out: Vec2, y: number, load: number) => set.add('heaterOutlet', at, y, out, { load, label: 'Water heater' });

/** Downpipes at the roof's corners, chambers round the house and a soakaway in the garden. */
export function rainwater(house: House, ground: PointSet, rules: CodeRules): void {
  const { outlines } = ground.storey;
  if (!outlines.length || ground.of('downpipe').length) return;
  for (const o of outlines) {
    const roof = area(o);
    const wide = roof > 300;
    const count = Math.max(2, Math.ceil(roof / (rules.rain.areaPerPipe * (wide ? 3 : 1))));
    for (const at of downpipes(orient(o), count, house.site.roof.kind !== 'flat')) ground.add('downpipe', at, 0, null, { load: Math.round((roof / count / 3600) * rules.rain.intensity * 100) / 100, label: `${wide ? Math.max(110, rules.rain.downpipe) : rules.rain.downpipe} mm` });
  }
  const starts = ground.of('downpipe').map(planOf);
  const at = soakawayPlace(house, starts, rules);
  const root = at ?? add(streetPoint(house, starts[0], RAIN_RING), { x: 0, y: 0 });
  if (at && !ground.of('soakaway').length) ground.add('soakaway', at, -1.2, null, { label: 'Soakaway', load: Math.round(outlines.reduce((s, o) => s + area(o), 0) * 0.02 * 10) / 10 });
  if (!at && !ground.of('sewer').length) ground.add('sewer', root, -0.05, null, { label: 'Rainwater sewer' });
  chambers(ground, 'rainChamber', starts, ground.of('soakaway').map(planOf)[0] ?? root, RAIN_RING, rules.waste.chamberSpacing, 'RW');
}

/** The two the roof is drawn with first (site/roof/roofSolids.ts), then the other corners, then evenly along the long sides. */
function downpipes(outline: Vec2[], count: number, pitched: boolean): Vec2[] {
  const n = outline.length;
  const sides = outline.map((a, i) => ({ a, b: outline[(i + 1) % n], l: dist(a, outline[(i + 1) % n]) }));
  let first = 0;
  sides.forEach((s, i) => s.l > sides[first].l + 0.01 && (first = i));
  const on = ({ a, b, l }: (typeof sides)[0], t: number): Vec2 => {
    const d = normalize(sub(b, a));
    return { x: a.x + d.x * t * l + d.y * 0.06, y: a.y + d.y * t * l - d.x * 0.06 };
  };
  const ends = (s: (typeof sides)[0]) => [on(s, 0.18 / s.l), on(s, 1 - 0.18 / s.l)];
  const long = [sides[first], [...sides].filter((s) => s !== sides[first]).sort((p, q) => Math.abs(dot(sub(q.b, q.a), sub(sides[first].b, sides[first].a))) - Math.abs(dot(sub(p.b, p.a), sub(sides[first].b, sides[first].a))))[0]];
  // every eave of a pitched roof has its own gutter
  if (pitched && count <= 2) return [ends(long[0])[0], ends(long[1])[0]];
  if (count <= 2) return ends(sides[first]);
  if (count <= 4) return long.flatMap(ends).slice(0, pitched ? 4 : count);
  const each = Math.ceil(count / 2);
  return long.flatMap((s) => Array.from({ length: each }, (_, i) => on(s, Math.min(1 - 0.18 / s.l, Math.max(0.18 / s.l, i / (each - 1))))));
}

/** Far enough from the house, inside the plot, not under a pool, terrace or drive. */
function soakawayPlace(house: House, from: Vec2[], rules: CodeRules): Vec2 | null {
  const b = boundsOf(house.plot);
  const away = scale(house.street, -1);
  const mid = scale(from.reduce(add, { x: 0, y: 0 }), 1 / from.length);
  const busy = house.site.zones.filter((z) => ['pool', 'deck', 'patio', 'driveway', 'road', 'court'].includes(z.kind) && z.boundary.length > 2);
  let best: Vec2 | null = null;
  let bestCost = Infinity;
  for (let x = b.minX + 2; x <= b.maxX - 2 + 1e-6; x += 1)
    for (let y = b.minY + 2; y <= b.maxY - 2 + 1e-6; y += 1) {
      const p = { x, y };
      const gap = Math.min(...house.storeys.flatMap((s) => s.outlines).map((o) => (pointInPolygon(p, o) ? 0 : edgeDistance(p, o))));
      if (gap < rules.rain.soakawayDistance || busy.some((z) => pointInPolygon(p, z.boundary) || edgeDistance(p, z.boundary) < 1)) continue;
      const cost = dist(p, mid) - dot(sub(p, mid), away) * 0.6;
      if (cost < bestCost - 1e-6) [best, bestCost] = [p, cost];
    }
  return best;
}

/** Fans in wet rooms, the hood, fresh-air inlets over windows; roof fans and louvres in halls. */
export function ventilation(set: PointSet, rules: CodeRules): void {
  const { storey } = set;
  const { floor } = storey;
  const top = floor.height;
  const outlet = (from: Vec2, y: number, room: RoomInfo, load: number) => {
    const own = room.faces.filter((f) => f.exterior);
    // through the room's own outside wall if there is one, else over the ceiling to the nearest
    const inner = placeNear(own.length ? own : storey.rooms.flatMap((r) => r.faces.filter((f) => f.exterior)), floor.openings, from, { height: y, corner: 0.2, jamb: 0.1, behindFurniture: true });
    if (!inner) return;
    set.add('outletGrille', sub(inner.at, scale(inner.out, inner.face.wall.thickness)), y, scale(inner.out, -1), { load, wallId: inner.face.wall.id });
  };
  for (const room of storey.rooms) {
    const h = Math.min(top - 0.3, 2.4);
    if (room.use === 'hall') {
      const flow = (room.area * top * rules.air.hallChanges) / 3.6;
      const n = Math.min(12, Math.max(1, Math.ceil(flow / 1500)));
      const grid = ceilingGrid(room.boundary, Math.sqrt(room.area / n) * 1.15);
      const fans = grid.length > n ? grid.filter((_, i) => i % Math.ceil(grid.length / n) === 0) : grid;
      for (const p of fans) set.add('roofFan', p, top, null, { load: Math.round(flow / fans.length) });
      const outer = room.faces.filter((f) => f.exterior).sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 2);
      for (const f of outer)
        for (let i = 0; i < Math.max(1, Math.ceil(fans.length / 2)); i++) {
          const want = spotOn(f, f.from + ((i + 0.5) * (f.to - f.from)) / Math.max(1, Math.ceil(fans.length / 2)));
          const s = placeNear([f], floor.openings, want.at, { height: 1, corner: 1, jamb: 0.8, taken: set.taken, gap: 1 });
          if (s) set.onWall('louvre', s, 1, { load: Math.round(flow / 2 / Math.max(1, Math.ceil(fans.length / 2))) });
        }
      continue;
    }
    if (room.wet) {
      const flow = room.use === 'utility' ? rules.air.utility : room.use === 'wc' ? rules.air.wc : rules.air.bathroom;
      const by = room.devices.find((d) => d.kind === 'shower') ?? room.devices.find((d) => d.kind === 'wc') ?? room.devices.find((d) => d.kind === 'bath');
      const own = room.faces.filter((f) => f.exterior);
      const spot = placeNear(own.length ? own : room.faces, floor.openings, by?.at ?? room.centre, { height: h, corner: 0.3, jamb: 0.2, taken: set.taken, gap: 0.3, behindFurniture: true });
      if (spot) {
        set.onWall('extractFan', spot, h, { load: flow });
        outlet(spot.at, h, room, flow);
      }
    }
    if (room.hasKitchen) {
      const hood = room.devices.find((d) => d.kind === 'hood') ?? room.devices.find((d) => ['hob', 'cooker'].includes(d.kind));
      const spot = hood ? fixtureSpot(hood, 0) : placeNear(room.faces.filter((f) => f.exterior), floor.openings, room.centre, { height: h, corner: 0.4, taken: set.taken, gap: 0.3 });
      if (spot) {
        set.add(hood ? 'cookerHood' : 'extractFan', spot.at, hood ? 1.75 : h, spot.out, { load: hood ? rules.air.kitchen : rules.air.kitchen * 2, ...(hood && { itemId: hood.id }) });
        outlet(spot.at, h, room, rules.air.kitchen);
      }
    }
    if (rules.air.inletArea && ['living', 'bedroom', 'study', 'dining'].includes(room.use)) {
      const windows = floor.openings.filter((o) => (o.kind === 'window' || o.style === 'sliding') && room.faces.some((f) => f.exterior && f.wall.id === o.hostWallId && o.offset > f.from && o.offset < f.to));
      for (const o of windows.slice(0, 2)) {
        const face = room.faces.find((f) => f.wall.id === o.hostWallId && o.offset > f.from && o.offset < f.to)!;
        set.onWall('airInlet', spotOn(face, o.offset), Math.min(top - 0.1, o.sillHeight + o.height + 0.05), { load: rules.air.inletArea, label: `${rules.air.inletArea} mm²` });
      }
    }
  }
}

export function heating(house: House, sets: PointSet[], rules: CodeRules): void {
  const heated = sets.some((s) => s.storey.rooms.length);
  if (!heated || !rules.heat.wattsPerM2) return;
  for (const set of sets) {
    const { storey } = set;
    const { openings } = storey.floor;
    for (const room of storey.rooms) {
      if (room.use === 'garage') continue;
      if (room.use === 'hall') {
        const watts = room.area * rules.heat.wattsPerM2 * Math.min(2, storey.floor.height / 3);
        const n = Math.max(2, Math.ceil(watts / 30000));
        const long = room.faces.filter((f) => f.to - f.from > 4).sort((a, b) => b.to - b.from - (a.to - a.from)).slice(0, 2);
        const h = Math.min(storey.floor.height - 0.8, 4);
        for (let i = 0; i < n; i++) {
          const f = long[i % long.length];
          if (!f) break;
          const row = Math.ceil(n / long.length);
          const want = spotOn(f, f.from + ((Math.floor(i / long.length) + 0.5) * (f.to - f.from)) / row);
          const s = placeNear([f], openings, want.at, { height: h, corner: 1, jamb: 0.6, taken: set.taken, gap: 0.8 });
          if (s) set.onWall('unitHeater', s, h, { load: Math.round(watts / n / 100) * 100 });
        }
        continue;
      }
      if (!rules.heat.emitters) continue;
      const watts = Math.max(300, room.area * rules.heat.wattsPerM2 * (room.use === 'bathroom' ? 1.3 : 1));
      const rail = room.devices.find((d) => d.kind === 'towelRail');
      if (rail || room.use === 'bathroom') {
        const want = rail ? rail.back : room.centre;
        const s = placeNear(room.faces, openings, want, { height: 1.1, corner: 0.3, jamb: 0.1, taken: set.taken, gap: 0.3 });
        if (s) set.onWall('towelRadiator', s, 1.1, { load: Math.round(watts / 50) * 50, ...(rail && { itemId: rail.id }) });
        continue;
      }
      if (room.area < 3) continue;
      const n = Math.max(1, Math.min(4, Math.ceil(watts / 2200)));
      const busy = room.devices.filter((d) => ['worktop', 'sink', 'hob', 'oven', 'fridge', 'cooker', 'tall', 'stairs', 'fireplace'].includes(d.kind));
      const free = room.faces.flatMap((f) => split(f, busy));
      const windows = openings.filter((o) => o.kind === 'window' && o.sillHeight > 0.45).flatMap((o) => {
        const f = free.find((x) => x.exterior && x.wall.id === o.hostWallId && o.offset > x.from + 0.4 && o.offset < x.to - 0.4);
        return f ? [spotOn(f, o.offset)] : [];
      });
      const o = (): PlaceOptions => ({ height: 0.35, corner: 0.6, jamb: 0.55, taken: set.taken.filter((t) => t.y < 0.36), gap: 1.4 });
      const placed: Vec2[] = [];
      for (let i = 0; i < n; i++) {
        const spot = windows.find((w) => placed.every((p) => dist(p, w.at) > 1.5)) ??
          placeNear(free, openings, placed.length ? add(room.centre, sub(room.centre, placed[0])) : room.centre, o());
        if (!spot || placed.some((p) => dist(p, spot.at) < 1.3)) break;
        set.onWall('radiator', spot, 0.35, { load: Math.round(watts / n / 50) * 50 });
        placed.push(spot.at);
      }
    }
  }
  const main = sets.find((s) => s.storey === house.ground);
  if (!main || !sets.some((s) => s.of('radiator', 'towelRadiator', 'unitHeater').length) || main.of('heatSource').length) return;
  const heaters = main.of('waterHeater');
  const spot = plantSpot(main, heaters.length ? planOf(heaters[0]) : (main.storey.rooms[0]?.centre ?? { x: 0, y: 0 }));
  const total = sets.reduce((s, set) => s + set.of('radiator', 'towelRadiator', 'unitHeater').reduce((a, p) => a + (p.load ?? 0), 0), 0);
  if (spot) main.onWall('heatSource', spot, 1, { load: total, label: `${Math.ceil(total / 1000)} kW` });
  for (const set of sets) {
    const room = set.storey.rooms.find((r) => r.use === 'living') ?? set.storey.rooms.find((r) => r.use === 'hall' || r.use === 'circulation') ?? set.storey.rooms[0];
    const door = room?.doors[0];
    const s = room && placeNear(room.faces, set.storey.floor.openings, door?.at ?? room.centre, { height: rules.heights.thermostat, corner: 0.3, jamb: 0.3, taken: set.taken, gap: 0.25 });
    if (s) set.onWall('thermostat', s, rules.heights.thermostat);
  }
}

export function gas(set: PointSet, rules: CodeRules): void {
  if (!rules.gasHob) return;
  const { storey } = set;
  for (const d of storey.devices) {
    if (d.kind !== 'hob' && d.kind !== 'cooker') continue;
    const s = fixtureSpot(d, 0.2);
    set.add('gasHob', s.at, 0.6, s.out, { itemId: d.id, load: 9000, ...(s.wallId && { wallId: s.wallId }) });
  }
  const hob = set.of('gasHob')[0];
  if (!hob || set.of('gasMeter').length) return;
  const spot = placeNear(storey.outside, storey.floor.openings, planOf(hob), { height: 0.6, corner: 0.3, jamb: 0.4 });
  if (spot) set.onWall('gasMeter', spot, 0.6);
}


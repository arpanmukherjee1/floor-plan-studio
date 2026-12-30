import { catalogFootprint, getCatalogItem } from '../../catalog/registry';
import { itemDims } from '../../catalog/dims';
import { pointInPolygon } from '../../geometry/roomFaces';
import { add, closestPointOnSegment, dist, lerp, normalize, perp, scale, sub } from '../../geometry/vec';
import type { Floor, Id, PlacedItem, Room, Vec2 } from '../../types/model';

/**
 * What a scan never contains but a room needs to look lived in: lamps, curtains, a rug, chairs at the table,
 * a picture, a plant. Nothing is added to a room that has such a thing already, and nothing stands in the way.
 */

type NewItem = Omit<PlacedItem, 'id'>;
type FloorPlan = Pick<Floor, 'walls' | 'openings' | 'items' | 'height'>;

const WET = /bath|toilet/i;
const SOFT = /living|bed|study|dining|room/i; // rooms that get curtains
const FACE_GAP = 0.02; // things hung on a wall

export function completeRooms(floor: FloorPlan, rooms: Pick<Room, 'name' | 'boundary'>[]): NewItem[] {
  return rooms.flatMap((r) => {
    const space = new Space(floor, r.boundary);
    chairs(space);
    rugs(space);
    onWalls(space);
    if (SOFT.test(r.name) && !WET.test(r.name)) curtains(space, floor);
    if (space.first(/^sofa/) && !space.first(/^plant/)) plant(space);
    lamps(space, floor.height, WET.test(r.name));
    return space.added;
  });
}

/** One room with everything in it. Directions: an item's front is `front(r)`, its right-hand side `right(r)`. */
export class Space {
  readonly added: NewItem[] = [];
  private readonly items: NewItem[];

  constructor(
    private readonly floor: FloorPlan,
    readonly outline: Vec2[],
  ) {
    this.items = floor.items.filter((i) => pointInPolygon(at(i), outline));
  }

  first = (id: RegExp): NewItem | undefined => this.items.find((i) => id.test(idOf(i)));
  every = (id: RegExp): NewItem[] => this.items.filter((i) => id.test(idOf(i)));

  put(id: Id, p: Vec2, rotation: number, params?: Record<string, number>): void {
    const item: NewItem = {
      source: { kind: 'catalog', catalogItemId: id },
      transform: { position: { x: p.x, y: 0, z: p.y }, rotationY: rotation, scale: { x: 1, y: 1, z: 1 } },
      ...(params && { params }),
    };
    this.items.push(item);
    this.added.push(item);
  }

  /** Is a footprint inside the room, off the walls, clear of doors and (unless it lies flat) of furniture? */
  fits(p: Vec2, w: number, d: number, rotation: number, { flat = false, gap = 0.03 } = {}): boolean {
    const steps = [-0.5, -0.25, 0, 0.25, 0.5];
    return steps.every((u) =>
      steps.every((v) => {
        const q = add(p, add(scale(right(rotation), u * w), scale(front(rotation), v * d)));
        if (!pointInPolygon(q, this.outline) || this.wallGap(q) < gap) return false;
        return !this.nearDoor(q) && (flat || !this.items.some((i) => idOf(i) !== 'rug' && covers(i, q)));
      }),
    );
  }

  private wallGap(p: Vec2): number {
    return Math.min(...this.floor.walls.map((w) => dist(p, closestPointOnSegment(p, w.start, w.end).point) - w.thickness / 2));
  }

  private nearDoor(p: Vec2): boolean {
    return this.floor.openings.some((o) => {
      const w = this.floor.walls.find((x) => x.id === o.hostWallId);
      return o.kind !== 'window' && !!w && dist(p, along(w, o.offset)) < o.width * 0.9;
    });
  }

  /** The wall right behind an item: where to hang something, and how it is turned. */
  wallBehind(i: NewItem): { p: Vec2; rotation: number; blocked: boolean } | null {
    const r = i.transform.rotationY;
    const back = add(at(i), scale(front(r), -size(i).d / 2));
    for (const w of this.floor.walls) {
      const near = closestPointOnSegment(back, w.start, w.end);
      if (dist(near.point, back) - w.thickness / 2 > 0.25 || Math.abs(front(r).x * (w.end.x - w.start.x) + front(r).y * (w.end.y - w.start.y)) > 0.1) continue;
      const offset = near.t * dist(w.start, w.end);
      const blocked = this.floor.openings.some((o) => o.hostWallId === w.id && Math.abs(o.offset - offset) < o.width / 2 + 0.6);
      return { p: add(near.point, scale(front(r), w.thickness / 2 + FACE_GAP)), rotation: r, blocked };
    }
    return null;
  }
}

function chairs(space: Space): void {
  for (const table of space.every(/^dining\.table/)) {
    if (space.first(/chair|bench/)) return;
    const r = table.transform.rotationY;
    const { w, d } = size(table);
    const perSide = Math.min(4, Math.max(1, Math.floor(w / 0.72)));
    for (const side of [1, -1])
      for (let k = 0; k < perSide; k++) {
        const p = add(at(table), add(scale(right(r), ((k + 0.5) / perSide - 0.5) * (w - 0.1)), scale(front(r), side * (d / 2 + 0.16))));
        const rotation = side === 1 ? r + Math.PI : r;
        const body = add(p, scale(front(r), side * 0.22)); // the part under the table does not count
        if (space.fits(body, 0.44, 0.1, rotation)) space.put('dining.chair', p, rotation);
      }
    // at the head when the long sides are blocked
    if (space.every(/^dining\.chair/).length < 4)
      for (const side of [1, -1]) {
        const p = add(at(table), scale(right(r), side * (w / 2 + 0.16)));
        const rotation = r + (side * Math.PI) / 2;
        if (space.fits(add(p, scale(right(r), side * 0.22)), 0.44, 0.1, rotation)) space.put('dining.chair', p, rotation);
      }
    if (space.every(/vase|bowl/).length === 0) space.put('vase', add(at(table), scale(right(r), 0.12)), r);
  }
}

function rugs(space: Space): void {
  if (space.first(/^rug/)) return;
  const table = space.first(/^coffee\.table/);
  const bed = space.first(/^bed/);
  const host = table ?? bed;
  if (!host) return;
  const r = host.transform.rotationY;
  const { w, d } = size(host);
  const wanted = table ? { w: w + 1.4, d: d + 1.4 } : { w: w + 1.1, d: 2.2 };
  const p = table ? at(host) : add(at(host), scale(front(r), 0.62));
  for (const k of [1, 0.9, 0.8, 0.7]) {
    const [width, depth] = [Math.max(1, wanted.w * k), Math.max(0.8, wanted.d * k)].map(round);
    if (space.fits(p, width, depth, r, { flat: true })) return space.put('rug', p, r, { width: Math.min(4, width), depth: Math.min(3, depth) });
  }
}

function onWalls(space: Space): void {
  const hang = (host: NewItem | undefined, id: Id, params?: Record<string, number>) => {
    const wall = host && space.wallBehind(host);
    if (wall && !wall.blocked) space.put(id, wall.p, wall.rotation, params);
  };
  if (!space.first(/^(art|picture)/)) {
    hang(space.first(/^sofa/), 'art.ridges', { width: 1.2, height: 0.8 });
    hang(space.first(/^bed/), 'art.ridges', { width: 1, height: 0.65 });
  }
  if (!space.first(/^tv\.(wall|retro)|^tv$/)) hang(space.first(/^tv\.unit/), 'tv.wall');
}

function curtains(space: Space, floor: FloorPlan): void {
  if (space.first(/^curtains/)) return;
  for (const o of floor.openings) {
    const w = floor.walls.find((x) => x.id === o.hostWallId);
    if (o.kind !== 'window' || !w || o.sillHeight > 1.2) continue;
    const across = perp(normalize(sub(w.end, w.start)));
    const middle = along(w, o.offset);
    const inward = [across, scale(across, -1)].find((n) => pointInPolygon(add(middle, scale(n, w.thickness / 2 + 0.1)), space.outline));
    if (!inward) continue;
    const p = add(middle, scale(inward, w.thickness / 2 + 0.115));
    const rotation = Math.atan2(-inward.x, inward.y);
    const height = Math.min(2.7, floor.height - 0.06, o.sillHeight + o.height + 0.22);
    // as wide as the wall and the furniture beside it allow
    const width = [0.6, 0.4, 0.2].map((extra) => round(o.width + extra)).find((v) => v >= 1 && v <= 4 && space.fits(p, v, 0.14, rotation, { gap: 0.02 }));
    if (width) space.put('curtains', p, rotation, { width, height: round(height) });
  }
}

function plant(space: Space): void {
  const corners = space.outline.map((c, i, all) => {
    const a = normalize(sub(all[(i + all.length - 1) % all.length], c));
    const b = normalize(sub(all[(i + 1) % all.length], c));
    return add(c, scale(add(a, b), 0.62));
  });
  const free = corners.find((p) => space.fits(p, 0.7, 0.7, 0));
  if (free) space.put('plant.tall', free, 0.4);
}

function lamps(space: Space, height: number, wet: boolean): void {
  if (space.every(/./).some((i) => getCatalogItem(idOf(i))?.fixture)) return;
  const table = space.first(/^dining\.table/);
  if (table) space.put('pendant.linear', at(table), table.transform.rotationY, { width: round(Math.min(2.4, Math.max(0.8, size(table).w * 0.7))) });
  for (const n of space.every(/^nightstand/)) space.put('table.lamp', at(n), n.transform.rotationY);
  const sofa = space.first(/^sofa/);
  if (sofa) {
    const r = sofa.transform.rotationY;
    const beside = [1, -1].map((s) => add(at(sofa), add(scale(right(r), s * (size(sofa).w / 2 + 0.32)), scale(front(r), -0.12))));
    const free = beside.find((p) => space.fits(p, 0.36, 0.36, r));
    if (free) space.put('floor.lamp', free, r);
  }
  const bed = space.first(/^bed/);
  // hanging lamps only over furniture, where nobody walks into them
  if (bed && height >= 2.4) space.put('pendant.light', add(at(bed), scale(front(bed.transform.rotationY), 0.3)), 0);
  else if (!table || polygonArea(space.outline) > 14) for (const p of spots(space.outline, wet ? 1.6 : 2.1)) space.put('downlight', p, 0);
}

/** Ceiling spots on an even grid. */
function spots(outline: Vec2[], step: number): Vec2[] {
  const axis = (v: number[]) => {
    const [from, to] = [Math.min(...v), Math.max(...v)];
    const n = Math.max(1, Math.round((to - from) / step));
    return Array.from({ length: n }, (_, k) => from + ((k + 0.5) * (to - from)) / n);
  };
  const ys = axis(outline.map((p) => p.y));
  return axis(outline.map((p) => p.x)).flatMap((x) => ys.map((y) => ({ x, y }))).filter((p) => pointInPolygon(p, outline));
}

const idOf = (i: NewItem): Id => (i.source.kind === 'catalog' ? i.source.catalogItemId : '');
const at = (i: NewItem): Vec2 => ({ x: i.transform.position.x, y: i.transform.position.z });
export const front = (r: number): Vec2 => ({ x: -Math.sin(r), y: Math.cos(r) });
export const right = (r: number): Vec2 => ({ x: Math.cos(r), y: Math.sin(r) });
const round = (v: number) => Math.round(v * 20) / 20;
const along = (w: { start: Vec2; end: Vec2 }, offset: number) => lerp(w.start, w.end, offset / (dist(w.start, w.end) || 1));
const polygonArea = (p: Vec2[]) => Math.abs(p.reduce((a, v, i) => a + v.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * v.y, 0)) / 2;

function size(i: NewItem): { w: number; d: number } {
  const def = getCatalogItem(idOf(i));
  const { w, d } = def ? itemDims(def, i) : catalogFootprint(idOf(i));
  return { w: w * i.transform.scale.x, d: d * i.transform.scale.z };
}

function covers(i: NewItem, p: Vec2): boolean {
  const to = sub(p, at(i));
  const r = i.transform.rotationY;
  const { w, d } = size(i);
  return Math.abs(to.x * right(r).x + to.y * right(r).y) < w / 2 && Math.abs(to.x * front(r).x + to.y * front(r).y) < d / 2;
}

import { catalogFootprint } from '../catalog/registry';
import { add, dist, normalize, perp, scale, sub } from '../geometry/vec';
import { front, right, Space } from '../scan/review/completeRooms';
import type { Floor, Id, PlacedItem, Room, Vec2 } from '../types/model';

/** The main furniture of rooms that are named but empty, standing at the walls and clear of doors. completeRooms adds the rest. */

type NewItem = Omit<PlacedItem, 'id'>;

export function furnishRooms(floor: Pick<Floor, 'walls' | 'openings' | 'items' | 'height'>, rooms: Pick<Room, 'name' | 'boundary' | 'areaSqm'>[]): NewItem[] {
  return rooms.flatMap((room) => {
    const space = new Space(floor, room.boundary);
    if (space.first(/./)) return [];
    const r = new Furnisher(space, floor);
    const { name, areaSqm: area } = room;
    if (/bed|schlaf|chambre|guest|master/i.test(name)) {
      const bed = (area > 8.5 && r.atWall('bed.double', { quiet: true })) || r.atWall('bed.single', { quiet: true });
      if (bed) r.beside(bed, 'nightstand');
      r.atWall('wardrobe', { tall: true });
      if (area > 16) r.atWall('dresser', {});
    } else if (/bath|\bbad\b|shower|ensuite|en-suite/i.test(name)) {
      if (!(area > 4.5 && r.atWall('bathtub', {}))) r.atWall('shower', { tall: true });
      r.atWall('toilet', {});
      r.atWall('sink', {});
    } else if (/\bwc\b|toilet|powder|cloak/i.test(name)) {
      r.atWall('toilet', {});
      r.atWall('sink', {});
    } else {
      const kitchen = /kitchen|küche|cuisine/i.test(name);
      const living = /living|lounge|sitting|family|wohn|séjour/i.test(name);
      if (kitchen) r.row(['fridge', 'kitchen.counter', 'kitchen.sink', 'kitchen.hob'], area > 9 ? 1 : 0.5);
      if (living) r.sittingArea();
      if (/dining|\bess/i.test(name) || ((kitchen || living) && area > 20)) r.inMiddle('dining.table') || r.inMiddle('dining.table.round');
      if (/study|office|büro|bureau/i.test(name)) {
        const desk = r.atWall('desk', {});
        if (desk) r.inFront(desk, 'office.chair', 0.12, true);
        r.atWall('bookshelf', { tall: true });
      }
      if (/utility|laundry/i.test(name)) r.atWall('washing.machine', {});
    }
    return space.added;
  });
}

interface Spot {
  id: Id;
  p: Vec2;
  rotation: number;
  /** Clear distance to the wall opposite. */
  length: number;
}

class Furnisher {
  private readonly sides: { a: Vec2; dir: Vec2; inward: Vec2; length: number; back: number; windows: { from: number; to: number }[] }[];

  constructor(
    private readonly space: Space,
    floor: Pick<Floor, 'walls' | 'openings'>,
  ) {
    const outline = space.outline;
    this.sides = outline
      .map((a, i) => {
        const b = outline[(i + 1) % outline.length];
        const dir = normalize(sub(b, a));
        const inward = perp(dir); // room outlines run so that the room lies on this side
        const middle = scale(add(a, b), 0.5);
        const wall = floor.walls.find((w) => Math.abs((w.end.x - w.start.x) * dir.y - (w.end.y - w.start.y) * dir.x) < 0.02 * dist(w.start, w.end) && onLine(middle, w.start, w.end));
        const windows = floor.openings.flatMap((o) => {
          const host = floor.walls.find((w) => w.id === o.hostWallId);
          if (!host || o.kind !== 'window' || !wall || host.id !== wall.id) return [];
          const at = add(host.start, scale(normalize(sub(host.end, host.start)), o.offset));
          const t = (at.x - a.x) * dir.x + (at.y - a.y) * dir.y;
          return [{ from: t - o.width / 2, to: t + o.width / 2 }];
        });
        return { a, dir, inward, length: dist(a, b), back: (wall?.thickness ?? 0.1) / 2 + 0.03, windows };
      })
      .sort((p, q) => q.length - p.length);
  }

  /** `quiet`: middle of the wall first (beds, sofas). `tall`: never before a window. */
  atWall(id: Id, { quiet = false, tall = false, order = this.sides }: { quiet?: boolean; tall?: boolean; order?: Furnisher['sides'] }): Spot | null {
    const { w, d } = catalogFootprint(id);
    for (const windowsToo of tall ? [false] : [false, true])
      for (const s of order) {
        const [from, to] = [s.back + w / 2 + 0.06, s.length - s.back - w / 2 - 0.06];
        const steps = Math.max(0, Math.floor((to - from) / 0.15));
        const spots = Array.from({ length: steps + 1 }, (_, i) => from + i * 0.15).filter((t) => t <= to + 1e-6);
        if (quiet) spots.sort((p, q) => Math.abs(p - s.length / 2) - Math.abs(q - s.length / 2));
        for (const t of spots) {
          if (!windowsToo && s.windows.some((o) => o.to > t - w / 2 && o.from < t + w / 2)) continue;
          const rotation = Math.atan2(-s.inward.x, s.inward.y);
          const p = add(add(s.a, scale(s.dir, t)), scale(s.inward, s.back + d / 2));
          // and room to stand in front of it
          if (!this.space.fits(p, w, d, rotation, { gap: 0 }) || !this.space.fits(add(p, scale(s.inward, d / 2 + 0.3)), w * 0.6, 0.5, rotation, { flat: true, gap: 0 })) continue;
          return this.put({ id, p, rotation, length: s.length });
        }
      }
    return null;
  }

  /** Kitchen units side by side along one wall. */
  row(ids: Id[], room: number): void {
    for (const s of this.sides) {
      let t = s.back + 0.05;
      const rotation = Math.atan2(-s.inward.x, s.inward.y);
      const placed = ids.map((id) => {
        const { w, d } = catalogFootprint(id);
        const spot = { id, rotation, length: s.length, p: add(add(s.a, scale(s.dir, t + w / 2)), scale(s.inward, s.back + d / 2)) };
        t += w;
        return this.space.fits(spot.p, w, d, rotation, { gap: 0 }) && this.space.fits(add(spot.p, scale(s.inward, d / 2 + room / 2)), w * 0.8, room, rotation, { gap: 0 }) ? spot : null;
      });
      if (placed.some((p) => !p)) continue;
      placed.forEach((p) => this.put(p!));
      return;
    }
    // no wall is long and free enough for all of it
    for (const id of ids) this.atWall(id, { tall: id === 'fridge' });
  }

  sittingArea(): void {
    const sofa = this.atWall('sofa.3seat', { quiet: true }) ?? this.atWall('sofa.2seat', { quiet: true });
    if (!sofa) return;
    this.inFront(sofa, 'coffee.table', 0.42);
    const n = front(sofa.rotation);
    const facing = this.sides.filter((s) => s.inward.x * n.x + s.inward.y * n.y < -0.95);
    this.atWall('tv.unit', { quiet: true, order: facing });
  }

  beside(host: Spot, id: Id): void {
    const [h, own] = [catalogFootprint(host.id), catalogFootprint(id)];
    for (const side of [-1, 1]) {
      const p = add(add(host.p, scale(right(host.rotation), side * (h.w / 2 + own.w / 2 + 0.05))), scale(front(host.rotation), own.d / 2 - h.d / 2));
      if (this.space.fits(p, own.w, own.d, host.rotation, { gap: 0 })) this.put({ id, p, rotation: host.rotation, length: 0 });
    }
  }

  inFront(host: Spot, id: Id, gap: number, facing = false): void {
    const [h, own] = [catalogFootprint(host.id), catalogFootprint(id)];
    const p = add(host.p, scale(front(host.rotation), h.d / 2 + own.d / 2 + gap));
    if (this.space.fits(p, own.w, own.d, host.rotation, { gap: 0.1 })) this.put({ id, p, rotation: host.rotation + (facing ? Math.PI : 0), length: 0 });
  }

  /** The free spot with the most room around it. */
  inMiddle(id: Id): boolean {
    const { w, d } = catalogFootprint(id);
    const { outline } = this.space;
    const [xs, ys] = [outline.map((p) => p.x), outline.map((p) => p.y)];
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const middle = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
    const spots: { p: Vec2; rotation: number; off: number }[] = [];
    for (let x = x0 + 0.5; x < x1; x += 0.25)
      for (let y = y0 + 0.5; y < y1; y += 0.25)
        for (const rotation of x1 - x0 > y1 - y0 ? [0, Math.PI / 2] : [Math.PI / 2, 0])
          if (this.space.fits({ x, y }, w + 1.3, d + 1.5, rotation, { gap: 0 })) spots.push({ p: { x, y }, rotation, off: dist({ x, y }, middle) });
    const best = spots.sort((a, b) => a.off - b.off)[0];
    if (best) this.put({ id, p: best.p, rotation: best.rotation, length: 0 });
    return !!best;
  }

  private put(s: Spot): Spot {
    this.space.put(s.id, s.p, s.rotation);
    return s;
  }
}

function onLine(p: Vec2, a: Vec2, b: Vec2): boolean {
  const l = dist(a, b);
  const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l;
  return t > -0.01 && t < l + 0.01 && Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / l < 0.02;
}

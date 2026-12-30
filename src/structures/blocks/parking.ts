import { at, item, rect, type NewMarking, type Sketch, type Storey } from '../layout';
import { arrow, hatch, Lines } from './markings';

/** Rows of parking bays either side of driving lanes. */

export const BAY = { width: 2.5, depth: 5, lane: 6 };
const PAINT = '#f1f1ec';
const BLUE = '#2a5ca8';

/** Bays that fit a field `length` long. */
export const baysAlong = (length: number): number => Math.max(1, Math.floor(length / BAY.width + 1e-6));

/** One row of bays from (x0, y) along +x, open towards `open` (1 = +y). */
export function bayRow(x0: number, y: number, count: number, open: 1 | -1, accessible = 0): NewMarking[] {
  const l = new Lines({ width: 0.1, color: PAINT });
  const back = y - (open * BAY.depth) / 2;
  const front = y + (open * BAY.depth) / 2;
  for (let i = 0; i <= count; i++) l.line('Bay line', at(x0 + i * BAY.width, back), at(x0 + i * BAY.width, front));
  l.line('Bay line', at(x0, back), at(x0 + count * BAY.width, back));
  for (let i = 0; i < Math.min(accessible, Math.floor(count / 2)); i++) {
    const x = x0 + i * 2 * BAY.width;
    l.area('Accessible bay', rect(x + 0.1, Math.min(back, front) + 0.1, x + BAY.width - 0.1, Math.max(back, front) - 0.1), BLUE);
    l.list.push(...hatch('Access strip', x + BAY.width + 0.1, Math.min(back, front) + 0.15, x + BAY.width + 1.35, Math.max(back, front) - 0.1, '#e5b72c'));
    // wheelchair user, reduced to what paint shows from a distance
    const [cx, cy] = [x + BAY.width / 2, y];
    l.circle('Wheelchair', at(cx, cy + 0.25), 0.42, { width: 0.1 });
    l.spot('Wheelchair', at(cx - 0.12, cy - 0.85), 0.14, { color: PAINT });
    l.path('Wheelchair', [at(cx - 0.12, cy - 0.65), at(cx - 0.05, cy), at(cx + 0.42, cy), at(cx + 0.62, cy + 0.6)], { width: 0.12 });
  }
  return l.list;
}

export interface Lot {
  /** Modules of lane with a row of bays each side. */
  modules: number;
  length: number;
}

export const MODULE = 2 * BAY.depth + BAY.lane;

/** Markings of a whole car park centred on (0, 0), lanes along x. Returns bay centres and which way cars face. */
export function parkingMarkings(length: number, modules: number, accessible = 2, inset = 0): { markings: NewMarking[]; bays: { x: number; y: number; turn: number }[] } {
  const markings: NewMarking[] = [];
  const bays: { x: number; y: number; turn: number }[] = [];
  const count = baysAlong(length - 2 * inset);
  const x0 = (-count * BAY.width) / 2;
  for (let m = 0; m < modules; m++) {
    const y = (m - (modules - 1) / 2) * MODULE;
    for (const s of [-1, 1] as const) {
      const cy = y + s * (BAY.lane / 2 + BAY.depth / 2);
      const special = m === 0 && s === -1 ? accessible : 0;
      markings.push(...bayRow(x0, cy, count, -s as 1 | -1, special));
      for (let i = special * 2; i < count; i++) bays.push({ x: x0 + (i + 0.5) * BAY.width, y: cy, turn: s > 0 ? 180 : 0 });
    }
    const way = m % 2 ? 180 : 0;
    for (const k of length > 30 ? [-0.3, 0.3] : [0]) markings.push(arrow(at(k * length, y), way));
  }
  return { markings, bays };
}

const PAINTS = ['mat.lacquer.white', 'mat.steel.grey', 'mat.lacquer.black', 'mat.steel.blue', 'mat.steel.signalred', 'mat.steel.galvanised'];

/** Cars in a share of the bays, always the same ones. */
export function parkCars(storey: Storey, bays: { x: number; y: number; turn: number }[], share: number, dx = 0, dy = 0): void {
  bays.forEach((b, i) => {
    if (((i * 7919 + 13) % 101) / 101 >= share) return;
    const offset = (((i * 31) % 7) - 3) * 0.03;
    item(storey, 'vehicle.car', b.x + dx + offset, b.y + dy, b.turn, { materials: { body: PAINTS[(i * 5) % PAINTS.length] } });
  });
}

/** Car park on the ground: asphalt, markings, cars. Centred on (cx, cy). */
export function groundParking(s: Sketch, storey: Storey, cx: number, cy: number, length: number, modules: number, cars = 0.55, accessible = 2): void {
  const h = (modules * MODULE) / 2;
  s.zone('road', rect(cx - length / 2, cy - h, cx + length / 2, cy + h), { name: 'Car park' });
  const { markings, bays } = parkingMarkings(length, modules, accessible);
  for (const m of markings) s.markings.push({ ...m, points: m.points.map((p) => at(p.x + cx, p.y + cy)) });
  parkCars(storey, bays, cars, cx, cy);
}

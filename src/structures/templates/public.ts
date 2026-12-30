import type { Id } from '../../types/model';
import { addFrame } from '../blocks/frame';
import { addHall } from '../blocks/hall';
import { groundParking, MODULE } from '../blocks/parking';
import { at, item, rect, shell, Sketch, wall, type LayoutWall, type Storey } from '../layout';
import { count, length, toggle, type Reader, type Template } from './types';

interface BlockSpec {
  room: string;
  /** Lays furniture into one room; `turn` is 180 for rooms on the south side, whose windows are at the bottom. */
  furnish: (st: Storey, cx: number, cy: number, w: number, d: number, south: boolean) => void;
  facade: Id;
  floor: Id;
  corridor: Id;
}

const INSIDE = 'mat.paint.white';

/** Storeys with a corridor in the middle and equal rooms both sides; stairs and washrooms at the ends. */
function corridorBlock(p: Reader, b: BlockSpec) {
  const s = new Sketch();
  const roomW = p.num('roomWidth');
  const roomD = p.num('roomDepth');
  const perSide = p.num('rooms');
  const corridor = p.num('corridor');
  const core = 5.4; // stairs and washrooms at both ends
  const L = perSide * roomW + 2 * core;
  const W = 2 * roomD + corridor;
  const H = p.num('height');
  const n = p.num('storeys');
  const [x0, x1, y0, y1] = [-L / 2, L / 2, -W / 2, W / 2];
  const [c0, c1] = [-corridor / 2, corridor / 2];
  for (let i = 0; i < n; i++) {
    const st = s.storey(H);
    const walls = shell(st, x0, y0, x1, y1, { thickness: 0.35, height: H, outside: b.facade });
    const part = { thickness: 0.15, height: H };
    const north = wall(st, at(x0, c0), at(x1, c0), part);
    const south = wall(st, at(x0, c1), at(x1, c1), part);
    const cross = (x: number, a: number, z: number) => wall(st, at(x, a), at(x, z), part);
    for (let k = 0; k <= perSide; k++) {
      const x = x0 + core + k * roomW;
      cross(x, y0, c0);
      cross(x, c1, y1);
    }
    const windows = (w: LayoutWall, x: number) => {
      const c = Math.max(1, Math.round((roomW - 0.6) / 2.4));
      for (let k = 0; k < c; k++) w.openings.push({ kind: 'window', at: Math.abs(w.start.x - (x + ((k + 0.5) / c) * roomW)), width: Math.min(1.9, roomW / c - 0.4), height: Math.min(1.9, H - 1.25), sill: 0.85 });
    };
    for (let k = 0; k < perSide; k++) {
      const x = x0 + core + k * roomW;
      windows(walls.north, x);
      windows(walls.south, x);
      north.openings.push({ kind: 'door', at: x + 0.9 - x0, width: 0.95, height: 2.1, style: 'glazed', materialId: 'mat.wood.oakveneer' });
      south.openings.push({ kind: 'door', at: x + roomW - 0.9 - x0, width: 0.95, height: 2.1, style: 'glazed', materialId: 'mat.wood.oakveneer' });
      for (const side of [-1, 1]) {
        const cy = side * (corridor / 2 + roomD / 2);
        const no = `${i}.${String(k + 1 + (side > 0 ? perSide : 0)).padStart(2, '0')}`;
        st.rooms.push({ at: at(x + roomW / 2, cy), name: `${b.room} ${no}`, floor: b.floor, ceiling: INSIDE });
        b.furnish(st, x + roomW / 2, cy, roomW - 0.2, roomD - 0.25, side > 0);
        for (const lx of roomW > 5 ? [-0.25, 0.25] : [0]) item(st, 'light.panel', x + roomW / 2 + lx * roomW, cy, 0);
      }
    }
    st.rooms.push({ at: at(0, 0), name: 'Corridor', floor: b.corridor, ceiling: INSIDE });
    const lamps = Math.max(2, Math.round(L / 7));
    for (let k = 0; k < lamps; k++) item(st, 'light.panel', x0 + ((k + 0.5) / lamps) * L, 0, 0);
    // stairs in two corners, washrooms in the others
    for (const end of [-1, 1]) {
      const cx = end * (L / 2 - core / 2);
      for (const side of [-1, 1]) {
        const cy = side * (corridor / 2 + roomD / 2);
        const stair = side * end > 0;
        const w = side < 0 ? north : south;
        st.rooms.push({ at: at(cx, cy), name: stair ? 'Stairs' : end < 0 ? 'WC 1' : 'WC 2', floor: stair ? b.corridor : 'mat.tile.white', ceiling: INSIDE });
        item(st, 'light.panel', cx, cy + side * (roomD / 2 - 1.2), 0);
        w.openings.push(stair ? { kind: 'opening', at: cx - x0, width: 1.8, height: Math.min(2.4, H - 0.3) } : { kind: 'door', at: cx - x0, width: 0.9, height: 2.1 });
        const outer = side < 0 ? walls.north : walls.south;
        outer.openings.push({ kind: 'window', at: Math.abs(outer.start.x - cx), width: stair ? 1.6 : 0.9, height: stair ? 1.9 : 0.6, sill: stair ? 0.85 : 1.7 });
        if (stair && i < n - 1) item(st, 'stairs', cx + end * (core / 2 - 0.95), cy - side * 0.1, side < 0 ? 0 : 180, { params: { rise: +(H + 0.2).toFixed(2), depth: Math.min(roomD - 1.6, 5.2), width: 1.3 } });
        if (!stair) {
          for (let k = 0; k < 3; k++) item(st, 'toilet', cx - 1.6 + k * 1.1, cy + side * (roomD / 2 - 0.55), side > 0 ? 180 : 0);
          for (let k = 0; k < 2; k++) item(st, 'sink', cx + end * (core / 2 - 0.45), cy - side * (roomD / 2 - 1.6 - k * 1.1), end > 0 ? 90 : -90);
        }
      }
    }
    if (i === 0) {
      walls.west.openings.push({ kind: 'door', at: W / 2, width: Math.min(1.9, corridor - 0.3), height: 2.3, style: 'glazed' });
      walls.east.openings.push({ kind: 'door', at: W / 2, width: Math.min(1.9, corridor - 0.3), height: 2.3, style: 'glazed' });
    } else {
      walls.west.openings.push({ kind: 'window', at: W / 2, width: Math.min(1.6, corridor - 0.4), height: 1.9, sill: 0.85 });
      walls.east.openings.push({ kind: 'window', at: W / 2, width: Math.min(1.6, corridor - 0.4), height: 1.9, sill: 0.85 });
    }
    for (const x of [x0 + core, x1 - core]) for (const y of [c0, c1]) st.members.push({ kind: 'column', from: { x, y: 0, z: y }, to: { x, y: H, z: y }, section: { shape: 'rect', w: 0.35, d: 0.35 }, materialId: 'mat.paint.white', auto: true });
    if (i === 0)
      for (const y of [y0, y1, c0, c1]) st.members.push({ kind: 'stripFooting', from: { x: x0, y: -0.6, z: y }, to: { x: x1, y: -0.6, z: y }, section: { shape: 'rect', w: 0.8, d: 0.5 }, materialId: 'mat.concrete.cast', auto: true });
  }
  s.site = { roof: { kind: 'flat', pitchDeg: 5, overhang: 0.05, materialId: 'mat.sheet.grey' }, facadeMaterialId: b.facade };
  return { s, L, W };
}

const blockFields = (rooms: number, w: number, d: number, corridor: number, storeys: number, height: number) => [
  count('rooms', 'Rooms per side', rooms, 1, 16), length('roomWidth', 'Room width', w, 2.8, 12, 0.1), length('roomDepth', 'Room depth', d, 3.5, 12, 0.1),
  length('corridor', 'Corridor', corridor, 1.5, 5, 0.1), count('storeys', 'Storeys', storeys, 1, 8), length('height', 'Ceiling height', height, 2.5, 4.5, 0.1),
];

export const school: Template = {
  id: 'school',
  name: 'School',
  group: 'Public',
  hint: 'Classrooms either side of a corridor, stairs, playground',
  fields: [...blockFields(4, 8.5, 7.5, 3, 2, 3.2), toggle('yard', 'Playground')],
  build(p) {
    const { s, L, W } = corridorBlock(p, {
      room: 'Classroom', facade: 'mat.brick.red', floor: 'mat.wood.oak', corridor: 'mat.tile.terrazzo',
      furnish(st, cx, cy, w, d) {
        // pupils face west, so the light comes from the side
        const cols = Math.max(1, Math.floor((w - 3) / 1.45));
        const rows = Math.max(1, Math.floor((d - 0.9) / 1.75));
        item(st, 'school.board', cx - w / 2 + 0.05, cy, -90);
        item(st, 'desk', cx - w / 2 + 1.35, cy + d * 0.22, 90);
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) item(st, 'school.desk', cx - w / 2 + 3 + c * 1.45, cy + (r - (rows - 1) / 2) * 1.7, -90);
      },
    });
    if (p.on('yard')) {
      s.zone('court', rect(-L / 2, W / 2 + 4, L / 2, W / 2 + 22), { name: 'Playground', materialId: 'mat.ground.asphalt' });
      const st = s.storeys[0];
      const y = W / 2 + 13;
      for (const x of [-1, 1]) item(st, 'sport.hoop', x * 11, y, x * 90);
      s.markings.push({ name: 'Playground lines', points: rect(-10.4, y - 6, 10.4, y + 6), closed: true, filled: false, width: 0.05, color: '#f4f4f0' }, { name: 'Playground lines', points: [at(0, y - 6), at(0, y + 6)], closed: false, filled: false, width: 0.05, color: '#f4f4f0' });
      for (let i = 0; i < 4; i++) item(st, 'picnic.table', L / 2 - 4, W / 2 + 6 + i * 4, 90);
      s.zone('path', rect(-L / 2 - 6, -1.5, -L / 2 - 0.18, 1.5));
    }
    return s.done();
  },
};

export const office: Template = {
  id: 'office',
  name: 'Office building',
  group: 'Public',
  hint: 'Offices along a corridor, stairs and washrooms at the ends',
  fields: [...blockFields(6, 4.2, 5, 2, 3, 3), toggle('parking', 'Car park', false)],
  build(p) {
    const { s, L, W } = corridorBlock(p, {
      room: 'Office', facade: 'mat.plaster.stucco', floor: 'mat.stone.microcement', corridor: 'mat.tile.slate',
      furnish(st, cx, cy, w, d, south) {
        const f = south ? 1 : -1;
        for (const x of w > 3.6 ? [-1, 1] : [0]) {
          item(st, 'desk', cx + x * (w / 2 - 0.85), cy + f * d * 0.14, x ? 90 * -x : 0);
          item(st, 'office.chair', cx + x * (w / 2 - 1.6), cy + f * d * 0.14, x ? 90 * x : 180);
        }
        item(st, 'filing.cabinet', cx, cy + f * (d / 2 - 0.4), south ? 180 : 0);
      },
    });
    for (const x of [-1, 1]) s.zone('path', rect(x * (L / 2 + 0.18), -1.5, x * (L / 2 + 7), 1.5));
    if (p.on('parking')) groundParking(s, s.storeys[0], 0, W / 2 + 6 + MODULE / 2, L, 1);
    return s.done();
  },
};

export const supermarket: Template = {
  id: 'supermarket',
  name: 'Shop or supermarket',
  group: 'Public',
  hint: 'Glazed front, shelving aisles, tills, chillers and a store room',
  fields: [length('length', 'Frontage', 36, 8, 90), length('width', 'Depth', 26, 8, 60), length('height', 'Height', 4.8, 3, 8, 0.1), toggle('parking', 'Car park')],
  build(p) {
    const s = new Sketch();
    const [L, W, H] = [p.num('length'), p.num('width'), p.num('height')];
    const st = s.storey(H);
    const t = 0.25;
    const walls = shell(st, -L / 2, -W / 2, L / 2, W / 2, { thickness: t, height: H, inside: INSIDE, outside: 'mat.sheet.anthracite' });
    const [hx, hy] = [L / 2 - t / 2, W / 2 - t / 2];
    addFrame(st, { length: 2 * hx, width: 2 * hy, bay: 7.5, roofAt: () => H - 0.02, kind: W > 16 ? 'truss' : 'post', innerRows: W > 32 ? 1 : 0, steel: 'mat.steel.white' });
    s.site = { roof: { kind: 'flat', pitchDeg: 5, overhang: 0.6, materialId: 'mat.sheet.grey' }, facadeMaterialId: 'mat.sheet.anthracite' };

    const store = W > 14 ? Math.min(6, W * 0.24) : 0;
    if (store) {
      const back = wall(st, at(-L / 2, -W / 2 + store), at(L / 2, -W / 2 + store), { thickness: 0.15, height: H, inside: INSIDE, outside: INSIDE });
      back.openings.push({ kind: 'opening', at: L * 0.3, width: 2.2, height: 2.4 });
      st.rooms.push({ at: at(0, -W / 2 + store / 2), name: 'Store room', floor: 'mat.concrete.floor', ceiling: 'mat.sheet.white' });
      walls.north.openings.push({ kind: 'door', at: L * 0.3, width: 3, height: Math.min(3.2, H - 0.5), style: 'sectional', materialId: 'mat.sheet.white' });
      for (let i = 0; i < Math.floor((L - 4) / 5); i++) item(st, 'industry.rack', -hx + 4 + i * 5, -hy + 0.65, 0, { params: { width: 2.92, levels: Math.max(1, Math.floor((H - 1.4) / 1.65)), fill: 80, seed: i } });
      for (const k of [-0.25, 0.25]) item(st, 'light.panel', k * L, -W / 2 + store / 2, 0, { z: -1 });
    }
    st.rooms.push({ at: at(0, W / 2 - 1), name: 'Sales floor', floor: 'mat.tile.terrazzo', ceiling: 'mat.sheet.white' });

    // front: glass bays with the entrance off-centre
    const bays = Math.max(2, Math.round(L / 3.6));
    const door = Math.floor(bays * 0.3);
    for (let i = 0; i < bays; i++)
      walls.south.openings.push(
        i === door
          ? { kind: 'door', at: ((i + 0.5) / bays) * L, width: Math.min(3, L / bays - 0.4), height: 2.6, style: 'sliding' }
          : { kind: 'window', at: ((i + 0.5) / bays) * L, width: L / bays - 0.35, height: Math.min(2.7, H - 1.2), sill: 0.35, style: 'picture', materialId: 'mat.metal.black' },
      );
    const inside0 = -W / 2 + store + 0.2;
    const tillsY = hy - 3.2;
    // chillers along the back and one side
    const chillers = Math.floor((L * 0.6) / 2.5);
    for (let i = 0; i < chillers; i++) item(st, 'shop.chiller', -hx + L * 0.36 + (i + 0.5) * 2.5, inside0 + 0.45, 0);
    // aisles run from the back towards the tills
    const [a0, a1] = [inside0 + 2.8, tillsY - 2.4];
    const run = Math.floor((a1 - a0) / 1) * 1;
    const aisles = Math.max(1, Math.floor((L - 3) / 2.9));
    if (run >= 2) for (let i = 0; i < aisles; i++) item(st, 'shop.gondola', -hx + 2 + (i + 0.5) * ((2 * hx - 4) / aisles), (a0 + a1) / 2, 90, { params: { width: run, stock: i + 1 } });
    const tills = Math.max(1, Math.min(8, Math.floor(L / 6)));
    for (let i = 0; i < tills; i++) item(st, 'shop.till', L * 0.08 - i * 2.4 + 1, tillsY + 0.2, 0);
    const [nx, ny] = [Math.max(1, Math.round(L / 6)), Math.max(1, Math.round((W - store) / 5))];
    for (let i = 0; i < nx; i++) for (let k = 0; k < ny; k++) item(st, 'light.panel', -hx + ((i + 0.5) / nx) * 2 * hx, inside0 + ((k + 0.5) / ny) * (hy - inside0), 0, { z: W > 16 ? -1.05 : -0.5 });

    s.zone('path', rect(-L / 2, W / 2 + 0.13, L / 2, W / 2 + 4), { name: 'Forecourt' });
    for (let i = 0; i < Math.floor(L / 3); i++) item(st, 'street.bollard', -L / 2 + 1.5 + i * 3, W / 2 + 3.7);
    if (p.on('parking')) groundParking(s, st, 0, W / 2 + 4.2 + MODULE / 2 + (L > 30 ? MODULE / 2 : 0), Math.max(20, L), L > 30 ? 2 : 1, 0.6, 2);
    return s.done();
  },
};

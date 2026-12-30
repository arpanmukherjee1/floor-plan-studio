import { groundParking, MODULE } from '../blocks/parking';
import { addHall, type Hall } from '../blocks/hall';
import { arrow, hatch, Lines } from '../blocks/markings';
import { addRacking } from '../blocks/racking';
import { at, item, rect, Sketch, wall, type LayoutWall } from '../layout';
import { choice, count, length, toggle, type Template } from './types';

const DOOR = { width: 1, height: 2.1 };

/** Offices built into the south-east corner of a hall, with a flat ceiling at 3 m. */
function officeBox(hall: Hall, w: number, d: number): void {
  const { storey, walls, hx, hy } = hall;
  const t = walls.south.thickness / 2;
  const [x0, y0, x1, y1] = [hx - w, hy - d, hx + t, hy + t];
  const look = { thickness: 0.12, height: 3, inside: 'mat.paint.white', outside: 'mat.paint.white' };
  const west = wall(storey, at(x0, y1), at(x0, y0), look);
  const north = wall(storey, at(x0, y0), at(x1, y0), look);
  const split = x0 + w * 0.6;
  const middle = wall(storey, at(split, y0), at(split, y1), look);
  west.openings.push({ kind: 'door', at: d * 0.55, ...DOOR, style: 'glazed' });
  north.openings.push({ kind: 'window', at: w * 0.3, width: Math.min(3, w * 0.4), height: 1.1, sill: 1, style: 'picture' });
  middle.openings.push({ kind: 'door', at: d * 0.4, width: 0.9, height: 2.1 });
  // windows and the staff entrance in the outside walls; the south wall runs east to west
  const south = (x: number) => walls.south.start.x - x;
  walls.south.openings.push({ kind: 'window', at: south(x0 + w * 0.42), width: Math.min(3, w * 0.35), height: 1.3, sill: 0.95, style: 'picture' });
  walls.south.openings.push({ kind: 'window', at: south(hx - w * 0.2), width: Math.min(2, w * 0.25), height: 1.3, sill: 0.95, style: 'picture' });
  walls.south.openings.push({ kind: 'door', at: south(x0 + 0.95), width: 1.1, height: 2.2, style: 'glazed' });
  const [ox, mx] = [(x0 + split) / 2, (split + hx) / 2];
  const cy = (y0 + hy) / 2;
  storey.rooms.push({ at: at(ox, cy), name: 'Office', floor: 'mat.wood.oak', ceiling: 'mat.paint.white' }, { at: at(mx, cy), name: 'Staff room', floor: 'mat.tile.slate', ceiling: 'mat.paint.white' });
  const lamp = { z: 3 - storey.height };
  for (const [lx, ly] of [[ox, cy], [mx, cy]]) item(storey, 'light.panel', lx, ly, 0, lamp);
  item(storey, 'desk', ox + 0.6, y0 + 0.5, 0);
  item(storey, 'office.chair', ox + 0.6, y0 + 1.25, 180);
  if (d > 5) {
    item(storey, 'desk', ox + 0.6, y0 + 3, 0);
    item(storey, 'office.chair', ox + 0.6, y0 + 3.75, 180);
  }
  item(storey, 'dining.table', mx, cy + 0.4, 90);
}

const alongSouth = (w: LayoutWall, x: number): number => w.start.x - x;

export const warehouse: Template = {
  id: 'warehouse',
  name: 'Warehouse',
  group: 'Industry',
  hint: 'Steel hall with loading docks, racking, offices and a yard',
  fields: [
    length('length', 'Length', 60, 15, 200, 1),
    length('width', 'Width', 40, 10, 100, 1),
    length('height', 'Height', 10, 4, 20),
    choice('frame', 'Structure', [['truss', 'Trusses, flat roof'], ['portal', 'Portal frames']]),
    length('bay', 'Frame spacing', 6, 4, 12),
    count('docks', 'Dock doors', 5, 0, 30),
    toggle('racking', 'Pallet racking'),
    toggle('office', 'Offices'),
    toggle('yard', 'Yard and parking'),
  ],
  build(p) {
    const s = new Sketch();
    const [L, W] = [Math.max(p.num('length'), p.num('width')), Math.min(p.num('length'), p.num('width'))];
    const H = p.num('height');
    const truss = p.text('frame') === 'truss';
    const hall = addHall(s, {
      length: L, width: W, height: H, bay: p.num('bay'), frame: truss ? 'truss' : 'portal', pitchDeg: truss ? 0 : 6, innerRows: Math.max(0, Math.ceil(W / (truss ? 30 : 45)) - 1),
      name: 'Warehouse', outside: 'mat.sheet.grey', inside: 'mat.sheet.white', floor: 'mat.concrete.floor', steel: 'mat.steel.grey', rails: true, bracing: true, rooflights: true,
    });
    const { storey, walls, hx, hy, clear } = hall;
    const office = p.on('office') && L >= 24 && W >= 15;
    const [ow, od] = [Math.min(12, L * 0.25), Math.min(7, W * 0.2)];
    if (office) officeBox(hall, ow, od);

    // docks along the front, in the part the offices leave free
    const front0 = -hx + 1;
    const front1 = office ? hx - ow - 1.5 : hx - 1;
    const docks = Math.min(p.num('docks'), Math.floor((front1 - front0) / 4.2));
    const dockX = Array.from({ length: docks }, (_, i) => front0 + ((i + 0.5) / docks) * (front1 - front0));
    for (const x of dockX) {
      walls.south.openings.push({ kind: 'door', at: alongSouth(walls.south, x), width: 3, height: 3.4, style: 'sectional', materialId: 'mat.sheet.white' });
      item(storey, 'industry.dock', x, W / 2 + 1.45, 0);
      item(storey, 'industry.leveller', x, hy - 1.35, 0);
    }
    if (H > 4.6) walls.west.openings.push({ kind: 'door', at: W * 0.72, width: 4, height: 4.2, style: 'roller' });
    walls.north.openings.push({ kind: 'door', at: L * 0.25, ...DOOR, style: 'flush' }, { kind: 'door', at: L * 0.75, ...DOOR, style: 'flush' });
    walls.east.openings.push({ kind: 'door', at: W * 0.3, ...DOOR, style: 'flush' });

    const stage = Math.max(office ? od + 2 : 0, Math.min(12, W * 0.28)); // floor space behind the docks
    if (p.on('racking')) addRacking(storey, { x0: -hx + 3.5, x1: hx - 3.5, y0: -hy + 0.75, y1: hy - stage, aisle: 3.2, height: clear, fill: 0.82 });
    const free1 = office ? hx - ow - 2 : hx - 2;
    const lines = new Lines({ width: 0.1, color: '#e3b22e' });
    lines.line('Walkway', at(-hx + 1.1, hy - stage + 0.9), at(free1, hy - stage + 0.9)).line('Walkway', at(-hx + 1.1, hy - stage + 2.1), at(free1, hy - stage + 2.1));
    if (stage > 7)
      dockX.forEach((x, i) => {
        lines.box(`Lane ${i + 1}`, x - 1.6, hy - stage + 2.8, x + 1.6, hy - 3);
        for (let k = 0; k < Math.floor((stage - 6.4) / 1.4); k++) for (const dx of [-0.7, 0.7]) if ((i * 5 + k * 3 + (dx > 0 ? 1 : 0)) % 4) item(storey, 'industry.pallet', x + dx, hy - 3.7 - k * 1.4, 0, { params: { stack: 0.8 + ((i + k) % 3) * 0.35 } });
      });
    storey.markings.push(...lines.list);
    item(storey, 'industry.forklift', free1 - 2, hy - stage + 3.2, -60);
    if (docks > 2) item(storey, 'industry.forklift', dockX[0] + 2.2, hy - stage + 1.5, 100, { materials: { body: 'mat.steel.yellow' } });

    if (p.on('yard')) {
      const depth = 34;
      const y0 = W / 2;
      s.zone('road', rect(-L / 2 - 8, y0, L / 2 + 2, y0 + depth), { name: 'Yard' });
      const y = new Lines({ width: 0.12, color: '#f1f1ec' });
      dockX.forEach((x, i) => {
        for (const d of [-1.85, 1.85]) y.line('Trailer bay', at(x + d, y0 + 0.8), at(x + d, y0 + 15));
        if (i % 2 === 0) item(storey, 'vehicle.trailer', x, y0 + 8.1, 0);
      });
      s.markings.push(...y.list, ...hatch('Keep clear', free1 + 0.5, y0 + 0.3, Math.min(L / 2 - 0.3, free1 + 3.4), y0 + 2.2, '#e5b72c'));
      s.markings.push(arrow(at(-L * 0.2, y0 + 26), 0, 4), arrow(at(L * 0.2, y0 + 26), 0, 4));
      groundParking(s, storey, L / 2 + 14, y0 + depth - 17 + 1, 24, 1 + Math.floor((depth - 18) / MODULE));
      // entrance road to the east, and light masts
      s.zone('path', rect(L / 2 - ow - 2, y0 + 0.001, L / 2 + 2, y0 + 1.8), { name: 'Footway', height: 0.12 });
    }
    return s.done();
  },
};

export const factory: Template = {
  id: 'factory',
  name: 'Factory hall',
  group: 'Industry',
  hint: 'Portal frames, overhead crane, machines and marked walkways',
  fields: [
    length('length', 'Length', 48, 15, 150, 1),
    length('width', 'Width', 24, 10, 45, 1),
    length('height', 'Eaves height', 8, 4, 16),
    length('bay', 'Frame spacing', 6, 4, 12),
    toggle('crane', 'Overhead crane'),
    toggle('machines', 'Machines'),
  ],
  build(p) {
    const s = new Sketch();
    const [L, W] = [Math.max(p.num('length'), p.num('width')), Math.min(p.num('length'), p.num('width'))];
    const H = p.num('height');
    const hall = addHall(s, {
      length: L, width: W, height: H, bay: p.num('bay'), frame: 'portal', pitchDeg: 8, name: 'Production', outside: 'mat.sheet.anthracite', inside: 'mat.sheet.white', roofMaterial: 'mat.sheet.grey',
      floor: 'mat.concrete.floor', steel: 'mat.steel.blue', bracing: true, rooflights: true,
    });
    const { storey, walls, hx, hy, clear } = hall;
    const n = Math.max(2, Math.round(L / 6));
    for (const w of [walls.north, walls.south]) for (let i = 1; i < n - 1; i++) w.openings.push({ kind: 'window', at: ((i + 0.5) / n) * L, width: 3.6, height: 1.4, sill: Math.min(H - 2, 3), style: 'picture' });
    walls.west.openings.push({ kind: 'door', at: W / 2, width: Math.min(4.5, W * 0.4), height: Math.min(4.5, H - 0.8), style: 'roller' });
    walls.east.openings.push({ kind: 'door', at: W / 2, width: Math.min(4.5, W * 0.4), height: Math.min(4.5, H - 0.8), style: 'roller' });
    walls.south.openings.push({ kind: 'door', at: 2.2, ...DOOR, style: 'flush' });
    walls.north.openings.push({ kind: 'door', at: 2.2, ...DOOR, style: 'flush' });
    const crane = p.on('crane') && H >= 6;
    if (crane) {
      const top = clear - 0.9;
      for (const side of [-1, 1]) {
        storey.members.push({ kind: 'beam', from: { x: -hx + 0.3, y: top - 0.25, z: side * (hy - 0.95) }, to: { x: hx - 0.3, y: top - 0.25, z: side * (hy - 0.95) }, section: { shape: 'I', w: 0.25, d: 0.5 }, materialId: 'mat.steel.yellow', label: 'Crane rail', auto: true });
      }
      item(storey, 'industry.crane', L * 0.12, 0, 0, { z: top - 2.3, params: { depth: +(2 * hy - 1.9).toFixed(2) } });
    }
    const lines = new Lines({ width: 0.12, color: '#e3b22e' });
    for (const d of [-1.8, 1.8]) lines.line('Gangway', at(-hx + 0.4, d), at(hx - 0.4, d));
    storey.markings.push(...lines.list);
    if (p.on('machines')) {
      const m = Math.max(1, Math.floor((L - 6) / 7));
      for (let i = 0; i < m; i++)
        for (const side of [-1, 1]) {
          const x = -hx + 3 + ((i + 0.5) / m) * (2 * hx - 6);
          const y = side * (hy * 0.5 + 1.3);
          if ((i + (side > 0 ? 1 : 0)) % 3 === 2) {
            item(storey, 'industry.workbench', x, y, side > 0 ? 180 : 0);
            item(storey, 'industry.pallet', x + 2.2, y, 0, { params: { stack: 0.6 } });
          } else item(storey, 'industry.machine', x, y, side > 0 ? 180 : 0);
          storey.markings.push(...new Lines({ width: 0.08, color: '#e3b22e' }).box('Machine area', x - 3, y - 1.9, x + 3, y + 1.9).list);
        }
    }
    item(storey, 'industry.forklift', -hx + 5, 0.2, -90);
    s.zone('road', rect(-L / 2 - 14, -W / 2 - 1, -L / 2, W / 2 + 1), { name: 'Yard' });
    s.zone('road', rect(L / 2, -W / 2 - 1, L / 2 + 8, W / 2 + 1), { name: 'Yard' });
    return s.done();
  },
};

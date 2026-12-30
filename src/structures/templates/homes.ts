import { at, item, rect, shell, Sketch, wall, type LayoutOpening, type LayoutWall } from '../layout';
import { choice, count, length, type Template } from './types';

const ROOFS: [string, string][] = [['gable', 'Pitched'], ['hip', 'Hipped'], ['flat', 'Flat']];
const roofOf = (kind: string) => ({ kind: kind as 'gable' | 'hip' | 'flat', pitchDeg: 38, overhang: kind === 'flat' ? 0.3 : 0.45, materialId: kind === 'flat' ? 'mat.roof.grey' : 'mat.roof.clay' });

const window = (x: number, width = 1.4, sill = 0.9, height = 1.3): LayoutOpening => ({ kind: 'window', at: x, width, height, sill });
/** Position along a wall of a plan coordinate. */
const on = (w: LayoutWall, x: number, y = 0): number => Math.abs(w.start.x === w.end.x ? w.start.y - y : w.start.x - x);

/** Two-storey house: hall, kitchen and living room below, bedrooms and bathroom above. Unfurnished. */
export const house: Template = {
  id: 'house',
  name: 'House',
  group: 'Homes',
  hint: 'Hall, kitchen, living room, bedrooms and bath, ready to furnish',
  fields: [length('length', 'Width', 10, 8, 16, 0.1), length('width', 'Depth', 9, 7.5, 14, 0.1), count('storeys', 'Storeys', 2, 1, 3), length('height', 'Ceiling height', 2.6, 2.3, 3.5, 0.05), choice('roof', 'Roof', ROOFS)],
  build(p) {
    const s = new Sketch();
    const [L, W, H, n] = [p.num('length'), p.num('width'), p.num('height'), p.num('storeys')];
    const [x, y] = [L / 2, W / 2];
    const hall = 2.5; // width of hall and landing, in the middle of the front
    const mid = 0.4; // wall between front and garden rooms
    const part = { thickness: 0.12, height: H };
    for (let i = 0; i < n; i++) {
      const st = s.storey(H);
      const o = shell(st, -x, -y, x, y, { thickness: 0.36, height: H });
      const [h0, h1] = [-hall / 2, hall / 2];
      const left = wall(st, at(h0, y), at(h0, -mid), part);
      const right = wall(st, at(h1, y), at(h1, -mid), part);
      const cross = wall(st, at(-x, -mid), at(x, -mid), part);
      const inner = { kind: 'door' as const, width: 0.86, height: 2.05 };
      left.openings.push({ ...inner, at: on(left, 0, 0.45) });
      right.openings.push({ ...inner, at: on(right, 0, 0.45) });
      if (i < n - 1) item(st, 'stairs', h0 + 0.55, y - 2.65, 0, { params: { rise: +(H + 0.2).toFixed(2), depth: Math.min(3.6, y - 0.9), width: 0.9 } });
      const oak = { floor: 'mat.wood.oak', ceiling: 'mat.paint.white' };
      const tiles = { floor: 'mat.tile.slate', ceiling: 'mat.paint.white' };
      const xl = (-x + h0) / 2;
      const xr = (x + h1) / 2;
      o.south.openings.push(window(on(o.south, xl)), window(on(o.south, xr)));
      if (i === 0) {
        o.south.openings.push({ kind: 'door', at: on(o.south, 0.35), width: 1.05, height: 2.15, style: 'panel' });
        cross.openings.push({ ...inner, width: 1.4, at: on(cross, 0), style: 'glazed' });
        o.north.openings.push({ kind: 'door', at: on(o.north, x * 0.45), width: 2.6, height: 2.2, style: 'sliding' }, window(on(o.north, -x * 0.5), 1.8));
        o.west.openings.push(window(on(o.west, 0, -y / 2)));
        o.east.openings.push(window(on(o.east, 0, y / 2)));
        st.rooms.push({ at: at(0, 1), name: 'Hall', ...tiles }, { at: at(xl, y / 2), name: 'Study', ...oak }, { at: at(xr, y / 2), name: 'Kitchen', ...tiles }, { at: at(0, -y / 2), name: 'Living room', ...oak });
      } else {
        const split = wall(st, at(0, -mid), at(0, -y), part);
        void split;
        for (const d of [-0.75, 0.75]) cross.openings.push({ ...inner, at: on(cross, d) });
        o.south.openings.push(window(on(o.south, 0), 0.9));
        o.north.openings.push(window(on(o.north, -x / 2), 1.6), window(on(o.north, x / 2), 1.6));
        o.west.openings.push(window(on(o.west, 0, -y / 2), 1.1));
        o.east.openings.push(window(on(o.east, 0, -y / 2), 1.1));
        st.rooms.push(
          { at: at(0, 1), name: 'Landing', ...oak }, { at: at(xl, y / 2), name: 'Bathroom', floor: 'mat.tile.white', ceiling: 'mat.paint.white' }, { at: at(xr, y / 2), name: 'Bedroom 3', ...oak },
          { at: at(-x / 2, -y / 2), name: 'Bedroom 1', ...oak }, { at: at(x / 2, -y / 2), name: 'Bedroom 2', ...oak },
        );
      }
    }
    s.site = { roof: roofOf(p.text('roof')), facadeMaterialId: 'mat.plaster.stucco' };
    s.zone('path', rect(-0.45, y + 0.2, 1.15, y + 6));
    s.zone('patio', rect(-1, -y - 3.6, x, -y - 0.2));
    s.zone('driveway', rect(-x, y + 1.2, -x + 3.2, y + 6));
    return s.done();
  },
};

/** One storey: open living space at one end, bedrooms and bath at the other. */
export const bungalow: Template = {
  id: 'bungalow',
  name: 'Bungalow',
  group: 'Homes',
  hint: 'Everything on one floor, with an open living space',
  fields: [length('length', 'Width', 14, 10, 24, 0.1), length('width', 'Depth', 8.5, 7, 14, 0.1), length('height', 'Ceiling height', 2.6, 2.3, 3.5, 0.05), choice('roof', 'Roof', ROOFS, 'hip')],
  build(p) {
    const s = new Sketch();
    const [L, W, H] = [p.num('length'), p.num('width'), p.num('height')];
    const [x, y] = [L / 2, W / 2];
    const st = s.storey(H);
    const o = shell(st, -x, -y, x, y, { thickness: 0.36, height: H });
    const part = { thickness: 0.12, height: H };
    const a = -x + L * 0.45; // end of the living space
    const [c0, c1] = [-0.65, 0.65]; // passage
    const main = wall(st, at(a, -y), at(a, y), part);
    const north = wall(st, at(a, c0), at(x, c0), part);
    const south = wall(st, at(a, c1), at(x, c1), part);
    const m = (a + x) / 2;
    wall(st, at(m, -y), at(m, c0), part);
    wall(st, at(m, c1), at(m, y), part);
    const door = { kind: 'door' as const, width: 0.86, height: 2.05 };
    main.openings.push({ kind: 'opening', at: on(main, 0, 0), width: 1, height: 2.1 });
    for (const cx of [(a + m) / 2, (m + x) / 2]) {
      north.openings.push({ ...door, at: cx - a });
      south.openings.push({ ...door, at: cx - a });
      o.north.openings.push(window(on(o.north, cx)));
      o.south.openings.push(cx < m ? { kind: 'door', at: on(o.south, cx), width: 1.05, height: 2.15, style: 'panel' } : window(on(o.south, cx), 0.9, 1.2, 1));
    }
    o.north.openings.push({ kind: 'door', at: on(o.north, (-x + a) / 2), width: 3, height: 2.2, style: 'sliding' });
    o.south.openings.push(window(on(o.south, (-x + a) / 2), 2.2));
    o.west.openings.push(window(on(o.west, 0, 0), 1.6));
    const oak = { floor: 'mat.wood.oak', ceiling: 'mat.paint.white' };
    st.rooms.push(
      { at: at((-x + a) / 2, 0), name: 'Living and kitchen', ...oak }, { at: at(m, 0), name: 'Passage', ...oak },
      { at: at((a + m) / 2, -y / 2), name: 'Bedroom 1', ...oak }, { at: at((m + x) / 2, -y / 2), name: 'Bedroom 2', ...oak },
      { at: at((a + m) / 2, y / 2), name: 'Entrance', floor: 'mat.tile.slate', ceiling: 'mat.paint.white' }, { at: at((m + x) / 2, y / 2), name: 'Bathroom', floor: 'mat.tile.white', ceiling: 'mat.paint.white' },
    );
    s.site = { roof: { ...roofOf(p.text('roof')), pitchDeg: 28 }, facadeMaterialId: 'mat.brick.white' };
    s.zone('path', rect((a + m) / 2 - 0.8, y + 0.2, (a + m) / 2 + 0.8, y + 6));
    s.zone('deck', rect(-x, -y - 3.4, a, -y - 0.2));
    return s.done();
  },
};

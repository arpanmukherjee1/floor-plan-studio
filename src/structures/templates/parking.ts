import { OPEN_CEILING_ID } from '../../catalog/materials';
import { addFrame } from '../blocks/frame';
import { BAY, baysAlong, groundParking, MODULE, parkCars, parkingMarkings } from '../blocks/parking';
import { at, item, rect, shell, Sketch, type Storey } from '../layout';
import { count, length, toggle, type Template } from './types';

export const carPark: Template = {
  id: 'parking',
  name: 'Car park',
  group: 'Parking',
  hint: 'Bays of 2.5 × 5 m with 6 m lanes, accessible bays first',
  fields: [length('length', 'Length', 50, 10, 200, 2.5), count('modules', 'Lanes', 2, 1, 8), count('accessible', 'Accessible bays', 2, 0, 10), toggle('cars', 'Parked cars')],
  build(p) {
    const s = new Sketch();
    const storey = s.storey(3);
    const [L, m] = [p.num('length'), p.num('modules')];
    groundParking(s, storey, 0, 0, L + 6, m, p.on('cars') ? 0.6 : 0, p.num('accessible'));
    s.zone('road', rect(L / 2 + 3, -(m * MODULE) / 2, L / 2 + 9.5, (m * MODULE) / 2), { name: 'Access road' });
    for (let i = 0; i < Math.ceil(L / 25); i++) {
      const x = -L / 2 + (i + 0.5) * (L / Math.ceil(L / 25));
      item(storey, 'street.light', x, -(m * MODULE) / 2 - 0.8, 0);
      if (m > 1) item(storey, 'street.light', x, (m * MODULE) / 2 + 0.8, 180);
    }
    return s.done();
  },
};

const DECK = 2.9; // m, floor to underside

export const multiStorey: Template = {
  id: 'multistorey',
  name: 'Multi-storey car park',
  group: 'Parking',
  hint: 'Open concrete decks with bays, columns, stairs and outside ramps',
  fields: [length('length', 'Length', 60, 40, 120, 2.5), count('modules', 'Lanes per deck', 2, 1, 4), count('storeys', 'Decks', 4, 2, 7), toggle('cars', 'Parked cars')],
  build(p) {
    const s = new Sketch();
    const [L, m, n] = [p.num('length'), p.num('modules'), p.num('storeys')];
    const W = m * MODULE + 1;
    const rise = DECK + 0.2;
    const look = { thickness: 0.2, height: 1.1, inside: 'mat.concrete.cast', outside: 'mat.concrete.cast' };
    const ramp = { width: 4, run: Math.min(L - 12, 36) };
    for (let i = 0; i < n; i++) {
      const top = i === n - 1;
      const st: Storey = s.storey(DECK);
      const walls = shell(st, -L / 2, -W / 2, L / 2, W / 2, look);
      const x0 = -ramp.run / 2;
      // ramps stand outside, by turns on the north and on the south side
      const up = i % 2 ? walls.south : walls.north;
      const down = i % 2 ? walls.north : walls.south;
      const foot = (w: typeof up, sign: number) => (w === walls.north ? L / 2 + sign : L / 2 - sign);
      if (!top) {
        up.openings.push({ kind: 'opening', at: foot(up, -(ramp.run / 2 + 2.6)), width: 4.4, height: 1.04 });
        const y = (i % 2 ? 1 : -1) * (W / 2 + ramp.width / 2 + 0.1);
        const run = (from: number, to: number, h0: number, h1: number, d = 0.25) =>
          st.members.push({ kind: 'beam', from: { x: from, y: h0 - d / 2, z: y }, to: { x: to, y: h1 - d / 2, z: y }, section: { shape: 'rect', w: ramp.width, d }, materialId: 'mat.concrete.cast', label: 'Ramp', auto: true });
        run(x0, -x0, 0.02, rise);
        run(x0 - 5, x0, 0.02, 0.02);
        run(-x0, -x0 + 5, rise, rise);
        for (const [f, t, h0, h1] of [[x0, -x0, 0.55, rise + 0.53], [-x0, -x0 + 5, rise + 0.53, rise + 0.53]])
          st.members.push({ kind: 'beam', from: { x: f, y: h0, z: y + Math.sign(y) * (ramp.width / 2 + 0.05) }, to: { x: t, y: h1, z: y + Math.sign(y) * (ramp.width / 2 + 0.05) }, section: { shape: 'rect', w: 0.12, d: 1.1 }, materialId: 'mat.concrete.cast', label: 'Ramp parapet', auto: true });
        for (const k of [0.45, 0.72, 1]) {
          const x = x0 + ramp.run * k + (k === 1 ? 2 : 0);
          const h = Math.min(1, k) * rise;
          for (const d of [-1, 1]) st.members.push({ kind: 'column', from: { x, y: i ? -0.2 : -0.05, z: y + d * 1.6 }, to: { x, y: h - 0.25, z: y + d * 1.6 }, section: { shape: 'rect', w: 0.35, d: 0.35 }, materialId: 'mat.concrete.cast', auto: true });
        }
      }
      if (i > 0) down.openings.push({ kind: 'opening', at: foot(down, ramp.run / 2 + 2.6), width: 4.4, height: 1.04 });
      if (i === 0) walls.east.openings.push({ kind: 'opening', at: W / 2 - (m > 1 ? MODULE / 2 : 0), width: 6, height: 1.04 });

      if (!top) addFrame(st, { length: L - 0.2, width: W - 0.2, bay: 7.5, roofAt: () => DECK, kind: 'post', innerRows: m * 2 - 1 > 1 ? m - 1 : 0, steel: 'mat.concrete.cast', section: 'rect', purlins: false, footings: i === 0 });
      const { markings, bays } = parkingMarkings(L - 12, m, i === 0 ? 2 : 0);
      st.markings.push(...markings);
      // the bays in front of the ramps stay clear
      if (p.on('cars')) parkCars(st, bays.filter((b) => Math.abs(b.x) < baysAlong(L - 12) * BAY.width * 0.42), 0.62 - i * 0.12);
      st.rooms.push({ at: at(0, 0), name: top ? 'Roof deck' : `Deck ${i + 1}`, floor: 'mat.concrete.floor', ceiling: top ? OPEN_CEILING_ID : 'mat.concrete.cast' });
      if (!top) {
        for (const x of [-0.3, 0, 0.3]) for (let k = 0; k < m; k++) item(st, 'light.panel', x * L, (k - (m - 1) / 2) * MODULE, 0, { z: DECK - 2.7 });
      }
    }
    s.site = { roof: { kind: 'none', pitchDeg: 5, overhang: 0, materialId: 'mat.sheet.grey' }, facadeMaterialId: 'mat.concrete.cast' };
    s.zone('road', rect(-L / 2 - 8, -W / 2 - 6, L / 2 + 14, W / 2 + 6), { name: 'Access road' });
    return s.done();
  },
};

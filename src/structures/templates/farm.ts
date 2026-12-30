import { addHall } from '../blocks/hall';
import { at, item, rect, Sketch, wall } from '../layout';
import { choice, length, toggle, type Template } from './types';

export const barn: Template = {
  id: 'barn',
  name: 'Barn',
  group: 'Farm',
  hint: 'Timber posts and rafters under a pitched roof, stalls and hay',
  fields: [
    length('length', 'Length', 24, 8, 80), length('width', 'Width', 13, 6, 30), length('height', 'Eaves height', 4, 2.6, 8),
    choice('color', 'Cladding', [['mat.sheet.red', 'Barn red'], ['mat.wood.deck', 'Timber'], ['mat.sheet.green', 'Green']]), toggle('stalls', 'Stalls and hay'),
  ],
  build(p) {
    const s = new Sketch();
    const [L, W] = [Math.max(p.num('length'), p.num('width')), Math.min(p.num('length'), p.num('width'))];
    const H = p.num('height');
    const { storey, walls, hx, hy } = addHall(s, {
      length: L, width: W, height: H, bay: 4, frame: 'portal', innerRows: W > 9 ? 2 : 0, pitchDeg: W > 18 ? 22 : 33, overhang: 0.5, name: 'Barn', outside: p.text('color'), inside: 'mat.wood.rustic', floor: 'mat.concrete.floor',
      steel: 'mat.wood.oakveneer', section: 'rect', roofMaterial: 'mat.sheet.anthracite', thickness: 0.15,
    });
    const door = { width: Math.min(4, W * 0.4), height: Math.min(3.6, H - 0.5) };
    walls.east.openings.push({ kind: 'door', at: W / 2, ...door, style: 'barn', materialId: 'mat.lacquer.white' });
    walls.west.openings.push({ kind: 'door', at: W / 2, ...door, style: 'barn', materialId: 'mat.lacquer.white' });
    const n = Math.max(2, Math.floor(L / 4));
    for (const w of [walls.north, walls.south]) for (let i = 0; i < n; i++) w.openings.push({ kind: 'window', at: ((i + 0.5) / n) * L, width: 1.1, height: 0.8, sill: Math.min(1.6, H - 1.2), style: 'grid' });
    if (p.on('stalls')) {
      const depth = hy - 2.2;
      const stalls = Math.max(1, Math.floor((L - 5) / 3.6));
      if (depth > 2) {
        const look = { thickness: 0.06, height: 1.4, inside: 'mat.wood.deck', outside: 'mat.wood.deck' };
        const x0 = -hx + 0.4;
        for (let i = 0; i <= stalls; i++) wall(storey, at(x0 + i * 3.6, -hy + 0.02), at(x0 + i * 3.6, -hy + depth), look);
        for (let i = 0; i < stalls; i++) {
          const front = wall(storey, at(x0 + i * 3.6, -hy + depth), at(x0 + (i + 1) * 3.6, -hy + depth), look);
          front.openings.push({ kind: 'opening', at: 1.8, width: 1.3, height: 1.34 });
        }
      }
      for (let i = 0; i < Math.max(2, Math.floor(L / 7)); i++) item(storey, 'farm.bales', -hx + 2.2 + i * 2.6, hy - 1, 180);
    }
    s.zone('gravel', rect(L / 2, -W / 2 - 2, L / 2 + 9, W / 2 + 2), { name: 'Farmyard' });
    return s.done();
  },
};

export const greenhouse: Template = {
  id: 'greenhouse',
  name: 'Greenhouse',
  group: 'Farm',
  hint: 'Glass on a slim galvanised frame, with growing beds',
  fields: [length('length', 'Length', 24, 4, 120), length('width', 'Width', 9.6, 3, 20, 0.2), length('height', 'Eaves height', 3, 2.2, 6), toggle('beds', 'Growing beds')],
  build(p) {
    const s = new Sketch();
    const [L, W] = [Math.max(p.num('length'), p.num('width')), Math.min(p.num('length'), p.num('width'))];
    const H = p.num('height');
    const { storey, walls, hx, hy } = addHall(s, {
      length: L, width: W, height: H, bay: 2.4, frame: 'portal', pitchDeg: 26, overhang: 0.05, name: 'Greenhouse', outside: 'mat.glass.clear', inside: 'mat.glass.clear', floor: 'mat.concrete.floor',
      steel: 'mat.steel.white', section: 'rect', roofMaterial: 'mat.glass.clear', thickness: 0.05, lamps: false,
    });
    const door = { kind: 'door' as const, at: W / 2, width: Math.min(1.8, W * 0.4), height: 2.1, style: 'glazed', materialId: 'mat.lacquer.white' };
    walls.east.openings.push({ ...door });
    walls.west.openings.push({ ...door });
    if (p.on('beds')) {
      const rows = Math.max(1, Math.floor((2 * hy - 0.4) / 1.9));
      const width = Math.min(12, 2 * hx - 2.4);
      const runs = Math.max(1, Math.round((2 * hx - 2) / (width + 0.8)));
      for (let r = 0; r < rows; r++)
        for (let k = 0; k < runs; k++) item(storey, 'farm.growbed', -hx + 1 + (k + 0.5) * ((2 * hx - 2) / runs), -hy + ((r + 0.5) / rows) * 2 * hy, 0, { params: { width: +width.toFixed(1), crop: (r + k) % 3 } });
    }
    s.zone('path', rect(L / 2 + 0.05, -1, L / 2 + 6, 1));
    return s.done();
  },
};

import { built, len, scanned } from './types';

const pachira = (v: string) => ['bark', 'leaves'].map((part) => `pachira_aquatica_01_${part}_${v}`);

export const DECOR = [
  // plants
  scanned('plant', 'decor', 'Arrowhead Plant', 'potted_plant_02', [0.6, 0.76, 0.58], {}),
  built('plant.tall', 'decor', 'Money Tree', [0.8, 0.75], {
    builderId: 'pot',
    materials: { pot: 'mat.ceramic.white' },
    params: [len('potWidth', 'Pot width', 0.46, 0.3, 0.6)],
    planted: [{ model: 'pachira_aquatica_01', nodes: pachira('d'), size: { w: 0.95, h: 1.6, d: 0.9 }, lift: 0.29 }],
  }),
  built('plant.calathea', 'decor', 'Calathea', [0.45, 0.45], {
    builderId: 'pot',
    materials: { pot: 'mat.stone.concrete' },
    planted: [{ model: 'calathea_orbifolia_01', nodes: ['calathea_orbifolia_01_a'], size: { w: 0.62, h: 0.44, d: 0.55 }, lift: 0.29 }],
  }),
  scanned('plant.ivy', 'decor', 'Terracotta Urn Plant', 'potted_plant_01', [0.5, 1.15, 0.54], {}),
  scanned('plant.succulent', 'decor', 'Succulent', 'potted_plant_04', [0.17, 0.27, 0.18], { mount: 'surface' }),
  // soft furnishings
  built('rug', 'decor', 'Rug', [2.0, 1.4], {
    materials: { body: 'mat.fabric.cream', border: 'mat.fabric.sand' },
    params: [len('width', 'Width', 2.0, 1.0, 4.0), len('depth', 'Depth', 1.4, 0.8, 3.0)],
  }),
  built('rug.lattice', 'decor', 'Lattice Rug', [2.4, 1.7], {
    builderId: 'latticeRug',
    materials: { body: 'mat.fabric.cream', border: 'mat.fabric.cream', pattern: 'mat.fabric.charcoal' },
    params: [len('width', 'Width', 2.4, 1.2, 4.0), len('depth', 'Depth', 1.7, 0.9, 3.0)],
  }),
  built('rug.round', 'decor', 'Round Rug', [1.8, 1.8], {
    builderId: 'roundRug',
    materials: { body: 'mat.fabric.gray', border: 'mat.fabric.charcoal' },
    params: [len('width', 'Width', 1.8, 1.0, 3.0)],
  }),
  built('curtains', 'decor', 'Curtains', [1.8, 0.14], {
    materials: { body: 'mat.fabric.white', handles: 'mat.metal.black' },
    params: [len('width', 'Width', 1.8, 1.0, 4.0), len('height', 'Height', 2.4, 1.4, 2.7)],
  }),
  scanned('pillows', 'decor', 'Throw Pillows', 'throw_pillows_01', [0.95, 0.42, 0.58], {
    mount: 'surface',
    materials: { body: 'mat.fabric.rust' },
    slots: [{ slot: 'body' }],
  }),
  built('pillow', 'decor', 'Cushion', [0.45, 0.45], { builderId: 'scatterPillow', materials: { body: 'mat.fabric.velvet' }, mount: 'surface' }),
  built('throw.folded', 'decor', 'Folded Throw', [0.45, 0.32], { builderId: 'foldedThrow', materials: { body: 'mat.fabric.teddy' }, mount: 'surface' }),
  // walls
  built('floor.mirror', 'decor', 'Floor Mirror', [0.7, 0.14], {
    builderId: 'floorMirror',
    materials: { frame: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 0.7, 0.4, 1.2), len('height', 'Height', 1.75, 1.2, 2.2)],
  }),
  built('mirror.round', 'decor', 'Round Mirror', [0.7, 0.03], {
    builderId: 'roundMirror',
    materials: { frame: 'mat.metal.brass' },
    params: [len('width', 'Width', 0.7, 0.4, 1.2)],
    mount: 'wall',
    mountHeight: 1.2,
  }),
  scanned('mirror.ornate', 'decor', 'Ornate Mirror', 'ornate_mirror_01', [0.6, 0.9, 0.04], { mount: 'wall', mountHeight: 1.15 }),
  scanned('picture.landscape', 'decor', 'Landscape Painting', 'fancy_picture_frame_01', [0.8, 0.61, 0.03], { mount: 'wall', mountHeight: 1.25 }),
  built('art.ridges', 'decor', 'Mountain Print', [1.0, 0.035], {
    builderId: 'artRidges',
    materials: { frame: 'mat.wood.black', sky: 'mat.paint.warmwhite', ridge1: 'mat.paint.gray', ridge2: 'mat.paint.sage', ridge3: 'mat.lacquer.green', ridge4: 'mat.paint.charcoal' },
    params: [len('width', 'Width', 1.0, 0.4, 1.8), len('height', 'Height', 0.7, 0.3, 1.4)],
    mount: 'wall',
    mountHeight: 1.2,
  }),
  built('art.print', 'decor', 'Abstract Print', [0.65, 0.03], {
    builderId: 'artPrint',
    materials: { frame: 'mat.wood.oakveneer', art1: 'mat.paint.terracotta', art2: 'mat.paint.sage', art3: 'mat.paint.navy' },
    params: [len('width', 'Width', 0.65, 0.3, 1.4), len('height', 'Height', 0.9, 0.3, 1.8)],
    mount: 'wall',
    mountHeight: 1.1,
  }),
  built('wall.slats', 'decor', 'Slatted Wall Panel', [2.4, 0.035], {
    builderId: 'slatPanel',
    materials: { body: 'mat.wood.oakveneer', back: 'mat.paint.charcoal' },
    params: [len('width', 'Width', 2.4, 0.4, 5.0), len('height', 'Height', 2.6, 0.6, 3.2)],
    mount: 'wall',
    mountHeight: 0.08,
  }),
  scanned('clock.wall', 'decor', 'Wall Clock', 'wall_clock', [0.32, 0.32, 0.05], { mount: 'wall', mountHeight: 1.75 }),
  // small things
  scanned('vase', 'decor', 'Ceramic Vase', 'ceramic_vase_01', [0.2, 0.4, 0.2], { materials: { body: 'mat.ceramic.white' }, slots: [{ slot: 'body' }], mount: 'surface' }),
  scanned('vase.tall', 'decor', 'Square Vase', 'ceramic_vase_03', [0.11, 0.41, 0.11], { materials: { body: 'mat.lacquer.green' }, slots: [{ slot: 'body', use: 'mat.lacquer.green' }], mount: 'surface' }),
  scanned('books', 'decor', 'Encyclopedia Set', 'book_encyclopedia_set_01', [0.55, 0.24, 0.16], { mount: 'surface' }),
  scanned('basket', 'decor', 'Wicker Basket', 'wicker_basket_01', [0.42, 0.16, 0.33], { mount: 'surface' }),
  built('bowl', 'decor', 'Bowl', [0.3, 0.3], { materials: { body: 'mat.stone.microcement' }, mount: 'surface' }),
  built('bowl.lemons', 'decor', 'Bowl of Lemons', [0.3, 0.3], { builderId: 'fruitBowl', materials: { body: 'mat.ceramic.white', fruit: 'mat.fixed.lemon' }, mount: 'surface' }),
  built('books.coffee', 'decor', 'Coffee Table Books', [0.34, 0.26], {
    builderId: 'coffeeTableBooks',
    materials: { cover1: 'mat.paint.charcoal', cover2: 'mat.paint.warmwhite', object: 'mat.wood.walnut' },
    mount: 'surface',
  }),
  built('vase.branches', 'decor', 'Vase with Eucalyptus', [0.6, 0.6], {
    builderId: 'branchVase',
    materials: { body: 'mat.stone.microcement', stems: 'mat.fixed.bark', leaves: 'mat.plant.eucalyptus' },
    params: [len('height', 'Height', 0.85, 0.5, 1.4)],
    mount: 'surface',
  }),
  built('candles', 'decor', 'Candle Tray', [0.26, 0.26], { materials: { body: 'mat.metal.brass' }, mount: 'surface' }),
  built('fireplace', 'decor', 'Fireplace', [1.4, 0.4], { materials: { body: 'mat.stone.marble' }, params: [len('width', 'Width', 1.4, 1.1, 2.0)], surfaceHeight: 1.15 }),
];

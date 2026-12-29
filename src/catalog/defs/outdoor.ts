import { built, len, scanned } from './types';

const TIMBER = 'mat.wood.deck';

/** Two rows of small shrubs, one turned round, so a planter looks full. */
const hedge = (w: number, h: number, lift: number) => [
  { model: 'shrub_04', size: { w, h, d: 0.36 }, lift },
  { model: 'shrub_04', yaw: Math.PI, size: { w: w * 0.95, h: h * 0.8, d: 0.3 }, lift },
];

/** One scanned shrub is a few thin stems; several turned copies make a bush. */
const shrub = (id: string, name: string, w: number, h: number) => {
  const stem = (node: string, yaw: number, k: number) => ({ model: 'shrub_02', nodes: [`shrub_02_${node}`], yaw, size: { w: w * k, h: h * k, d: w * k }, lift: -0.08 });
  return built(id, 'garden', name, [w, w], {
    builderId: 'none',
    planted: [stem('a', 0, 1), stem('b', 1.3, 0.9), stem('c', 2.4, 0.85), stem('d', 3.9, 0.95), stem('a', 5.1, 0.8), stem('c', 0.7, 0.7), stem('b', 4.4, 0.75)],
  });
};

export const OUTDOOR = [
  scanned('patio.table', 'outdoor', 'Patio Table', 'outdoor_table_chair_set_01', [0.72, 0.73, 0.72], {
    nodes: ['outdoor_table_chair_set_01_table'],
    surfaceHeight: 0.73,
  }),
  scanned('patio.chair', 'outdoor', 'Patio Chair', 'outdoor_table_chair_set_01', [0.48, 0.86, 0.6], {
    nodes: ['outdoor_table_chair_set_01_chair_02'],
    yaw: -0.27,
  }),
  scanned('picnic.table', 'outdoor', 'Picnic Table', 'wooden_picnic_table', [2.2, 0.75, 1.75], { yaw: Math.PI / 2, surfaceHeight: 0.75 }),
  built('garden.sofa', 'outdoor', 'Garden Sofa', [1.6, 0.8], {
    builderId: 'gardenSofa',
    materials: { body: 'mat.metal.black', cushions: 'mat.fabric.sand' },
    params: [len('width', 'Width', 1.6, 0.75, 2.4)],
  }),
  built('sun.lounger', 'outdoor', 'Sun Lounger', [0.7, 2.0], { builderId: 'sunLounger', materials: { body: TIMBER, cushions: 'mat.fabric.white' } }),
  built('parasol', 'outdoor', 'Parasol', [2.7, 2.7], {
    materials: { body: 'mat.fabric.sand', legs: 'mat.wood.oakveneer', base: 'mat.stone.granite' },
    params: [len('width', 'Width', 2.7, 2.0, 3.5)],
  }),
  built('barbecue', 'outdoor', 'Kettle Barbecue', [0.62, 0.62], { materials: { body: 'mat.lacquer.black', legs: 'mat.metal.steel' } }),
  scanned('fire.pit', 'outdoor', 'Stone Fire Pit', 'stone_fire_pit', [1.2, 0.34, 1.2], {}),
  built('pergola', 'outdoor', 'Pergola', [3.0, 3.0], {
    materials: { body: TIMBER },
    params: [len('width', 'Width', 3.0, 2.0, 5.0), len('depth', 'Depth', 3.0, 2.0, 5.0)],
  }),
  scanned('street.lamp', 'outdoor', 'Garden Lamp Post', 'street_lamp_01', [0.52, 2.9, 0.29], {
    slots: [{ slot: 'bulb', material: 'bulb', use: 'mat.fixed.bulb' }, { slot: 'glass', material: 'glass', use: 'mat.fixed.opal' }],
    fixture: { pos: [0, 2.62, 0], color: '#ffd29a', intensity: 20, distance: 11 },
  }),

  scanned('planter', 'garden', 'Planter Box', 'planter_box_01', [0.8, 0.4, 0.4], {
    builderId: 'soilBed',
    params: [len('width', 'Width', 0.8, 0.6, 1.4)],
    planted: hedge(0.7, 0.45, 0.32),
  }),
  scanned('planter.long', 'garden', 'Long Planter Box', 'planter_box_02', [1.25, 0.45, 0.47], {
    builderId: 'soilBed',
    planted: hedge(1.1, 0.5, 0.32),
  }),
  built('planter.square', 'garden', 'Square Planter', [0.5, 0.5], {
    builderId: 'squarePlanter',
    materials: { pot: 'mat.stone.concrete' },
    params: [len('width', 'Width', 0.5, 0.3, 1.0), len('depth', 'Depth', 0.5, 0.3, 1.0)],
    planted: [{ model: 'pachira_aquatica_01', nodes: ['pachira_aquatica_01_bark_c', 'pachira_aquatica_01_leaves_c'], size: { w: 0.98, h: 1.14, d: 0.93 }, lift: 0.44 }],
  }),
  shrub('shrub', 'Shrub', 1.3, 1.25),
  shrub('shrub.low', 'Low Shrub', 1.0, 0.75),
];

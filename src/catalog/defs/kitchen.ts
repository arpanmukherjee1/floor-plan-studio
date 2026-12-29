import { built, len } from './types';

const FITTED = { body: 'mat.lacquer.white', top: 'mat.stone.marble', handles: 'mat.metal.black' };
const STEEL = { body: 'mat.metal.steel', handles: 'mat.metal.chrome' };
const width = (def: number, min = 0.6, max = 3.6) => [len('width', 'Width', def, min, max)];

export const KITCHEN = [
  built('kitchen.counter', 'kitchen', 'Counter', [1.2, 0.6], { builderId: 'counter', materials: FITTED, params: width(1.2), surfaceHeight: 0.9 }),
  built('kitchen.sink', 'kitchen', 'Sink Counter', [1.2, 0.6], {
    builderId: 'sinkCounter',
    materials: { ...FITTED, sink: 'mat.metal.steel' },
    params: width(1.2),
    surfaceHeight: 0.9,
  }),
  built('kitchen.hob', 'kitchen', 'Hob and Oven Counter', [0.6, 0.6], { builderId: 'hobCounter', materials: FITTED, params: width(0.6, 0.6, 1.8), surfaceHeight: 0.9 }),
  built('kitchen.island', 'kitchen', 'Island', [1.8, 0.9], {
    builderId: 'island',
    materials: { ...FITTED, body: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 1.8, 1.2, 3.2), len('depth', 'Depth', 0.9, 0.7, 1.3)],
    surfaceHeight: 0.9,
  }),
  built('cabinet', 'kitchen', 'Base Cabinet', [0.6, 0.6], {
    builderId: 'baseCabinet',
    materials: { ...FITTED, body: 'mat.wood.oakveneer' },
    params: width(0.6, 0.3, 1.2),
    surfaceHeight: 0.9,
  }),
  built('kitchen.wall', 'kitchen', 'Wall Cabinet', [0.9, 0.35], {
    builderId: 'wallCabinet',
    materials: { body: 'mat.lacquer.white', handles: 'mat.metal.black' },
    params: [len('width', 'Width', 0.9, 0.3, 2.4), len('height', 'Height', 0.72, 0.4, 1.0)],
    mount: 'wall',
    mountHeight: 1.45,
  }),
  built('kitchen.tall', 'kitchen', 'Tall Oven Unit', [0.6, 0.6], {
    builderId: 'tallOvenUnit',
    materials: { body: 'mat.lacquer.white', handles: 'mat.metal.black' },
  }),
  built('fridge', 'appliances', 'Refrigerator', [0.7, 0.7], { materials: STEEL }),
  built('stove', 'appliances', 'Cooker', [0.6, 0.6], { builderId: 'cooker', materials: STEEL, surfaceHeight: 0.89 }),
  built('dishwasher', 'appliances', 'Dishwasher', [0.6, 0.6], { materials: STEEL, surfaceHeight: 0.85 }),
  built('washing.machine', 'appliances', 'Washing Machine', [0.6, 0.6], {
    builderId: 'washingMachine',
    materials: { body: 'mat.lacquer.white', handles: 'mat.metal.chrome' },
    surfaceHeight: 0.85,
  }),
  built('splashback', 'kitchen', 'Splashback', [2.4, 0.015], {
    materials: { body: 'mat.stone.marble' },
    params: [len('width', 'Width', 2.4, 0.4, 5.0), len('height', 'Height', 0.55, 0.1, 1.8)],
    mount: 'wall',
    mountHeight: 0.9,
  }),
  built('chef.corner', 'kitchen', 'Boards and Utensils', [0.6, 0.22], {
    builderId: 'chefCorner',
    materials: { body: 'mat.wood.oakveneer', crock: 'mat.ceramic.white' },
    mount: 'surface',
  }),
  built('hood', 'appliances', 'Extractor Hood', [0.6, 0.48], { materials: { body: 'mat.metal.steel' }, params: width(0.6, 0.6, 1.2), mount: 'wall', mountHeight: 1.6 }),
];

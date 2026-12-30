import { built, count, len } from './types';

const GALV = 'mat.steel.galvanised';
const COOL = '#fff3e4';

/** Warehouses, factories, vehicles. */
export const INDUSTRY = [
  built('industry.rack', 'storage', 'Pallet Racking', [2.92, 1.1], {
    builderId: 'rack', tags: ['warehouse', 'shelving', 'storage'],
    materials: { body: 'mat.steel.blue', beams: 'mat.steel.orange', pallets: 'mat.wood.deck' },
    params: [len('width', 'Run length', 2.92, 2.92, 60, 2.8), count('levels', 'Levels', 4, 1, 8), count('fill', 'Filled, %', 80, 0, 100), count('seed', 'Load mix', 1, 1, 99)],
  }),
  built('industry.pallet', 'storage', 'Pallet with Goods', [0.8, 1.2], {
    builderId: 'loadedPallet', tags: ['warehouse'], materials: { body: 'mat.fixed.cardboard', pallets: 'mat.wood.deck' }, params: [len('stack', 'Load height', 1.1, 0, 1.8, 0.05)],
  }),
  built('industry.forklift', 'structural', 'Forklift Truck', [1.1, 3.8], { builderId: 'forklift', tags: ['warehouse', 'vehicle'], materials: { body: 'mat.steel.orange', frame: 'mat.metal.black' } }),
  built('industry.dock', 'structural', 'Dock Shelter', [3.8, 2.9], { builderId: 'dock', tags: ['warehouse', 'loading bay'], materials: { body: GALV } }),
  built('industry.leveller', 'structural', 'Dock Leveller', [2.1, 2.5], { builderId: 'leveller', tags: ['warehouse', 'loading bay'], materials: { body: GALV } }),
  built('industry.crane', 'structural', 'Overhead Crane', [2.6, 18], {
    builderId: 'crane', tags: ['factory', 'gantry'], materials: { body: 'mat.steel.yellow', frame: 'mat.metal.black' }, params: [len('depth', 'Span', 18, 5, 45, 0.5)],
  }),
  built('industry.machine', 'structural', 'Machining Centre', [4, 2.6], { builderId: 'machine', tags: ['factory', 'cnc', 'milling'], materials: { body: 'mat.steel.white', frame: 'mat.metal.black' } }),
  built('industry.workbench', 'structural', 'Workbench', [2, 0.8], { builderId: 'workbench', tags: ['factory', 'workshop'], materials: { body: 'mat.steel.blue', top: 'mat.wood.oakveneer' }, surfaceHeight: 0.9 }),
  built('industry.highbay', 'lighting', 'High-Bay Lamp', [0.38, 0.38], {
    builderId: 'highbay', tags: ['warehouse', 'hall'], materials: { body: 'mat.metal.black' }, mount: 'ceiling', fixture: { pos: [0, 1.9, 0], color: COOL, intensity: 90, distance: 22 },
  }),
  built('light.panel', 'lighting', 'Office Panel Light', [1.2, 0.3], {
    builderId: 'panelLamp', tags: ['office', 'school', 'shop'], materials: { body: 'mat.lacquer.white' }, mount: 'ceiling', fixture: { pos: [0, 2.6, 0], color: COOL, intensity: 14, distance: 9 },
  }),
  built('vehicle.car', 'outdoor', 'Car', [1.9, 4.3], { builderId: 'car', tags: ['vehicle', 'parking'], materials: { body: 'mat.lacquer.white' } }),
  built('vehicle.trailer', 'outdoor', 'Articulated Lorry', [2.6, 16.2], { builderId: 'trailer', tags: ['vehicle', 'truck', 'warehouse'], materials: { body: 'mat.lacquer.white', cab: 'mat.steel.blue' } }),
];

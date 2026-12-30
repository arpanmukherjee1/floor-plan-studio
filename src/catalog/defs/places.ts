import { built, count, len } from './types';

const GALV = 'mat.steel.galvanised';
const BLACK = 'mat.metal.black';

/** Shops, schools, farms and streets. */
export const PLACES = [
  built('shop.gondola', 'storage', 'Shop Shelving', [4, 1], {
    builderId: 'gondola', tags: ['supermarket', 'shop', 'aisle'], materials: { body: 'mat.lacquer.white' }, params: [len('width', 'Length', 4, 1, 30, 1), count('stock', 'Goods mix', 1, 1, 50)],
  }),
  built('shop.chiller', 'storage', 'Chiller Cabinet', [2.5, 0.9], { builderId: 'chiller', tags: ['supermarket', 'shop', 'fridge'], materials: { body: 'mat.lacquer.white' }, params: [len('width', 'Length', 2.5, 1.2, 3.8, 0.1)] }),
  built('shop.till', 'storage', 'Checkout', [1.5, 2.2], { builderId: 'till', tags: ['supermarket', 'shop', 'cashier'], materials: { body: 'mat.lacquer.white' } }),
  built('school.board', 'office', 'Whiteboard', [2.4, 0.08], { builderId: 'board', tags: ['classroom', 'office'], mount: 'wall', materials: { body: 'mat.lacquer.white' }, params: [len('width', 'Width', 2.4, 1, 4.5, 0.1)] }),
  built('school.desk', 'office', 'School Desk with Chairs', [1.3, 1.2], { builderId: 'schoolDesk', tags: ['classroom'], materials: { top: 'mat.wood.oakveneer', body: BLACK, seat: 'mat.steel.blue' } }),
  built('farm.bales', 'garden', 'Straw Bales', [2.44, 1.2], { builderId: 'bales', tags: ['barn', 'hay'], materials: { body: 'mat.ground.straw' } }),
  built('farm.growbed', 'garden', 'Growing Bed', [4, 1.1], {
    builderId: 'growbed', tags: ['greenhouse', 'vegetables'], materials: { body: 'mat.wood.deck', crop: 'mat.plant.green' }, params: [len('width', 'Length', 4, 1, 12, 0.5), len('depth', 'Width', 1.1, 0.6, 1.6), count('crop', 'Crop', 0, 0, 2)],
  }),
  built('street.light', 'outdoor', 'Street Light', [0.28, 1.6], {
    builderId: 'streetLight', tags: ['parking', 'road'], materials: { body: GALV }, params: [len('height', 'Height', 6, 4, 10, 0.5)], fixture: { pos: [0, 5.8, 0.45], color: '#fff0d8', intensity: 160, distance: 26 },
  }),
  built('street.bollard', 'outdoor', 'Bollard', [0.2, 0.2], { builderId: 'bollard', tags: ['road', 'parking'], materials: { body: BLACK } }),
  built('street.shelter', 'outdoor', 'Bus Shelter', [3.6, 1.5], { builderId: 'busShelter', tags: ['road', 'bus stop'], materials: { body: 'mat.steel.anthracite', glass: 'mat.glass.clear', seat: 'mat.wood.deck' } }),
  built('site.meshfence', 'outdoor', 'Mesh Fence', [5, 0.08], { builderId: 'meshFence', tags: ['fence', 'sport', 'security'], materials: { body: 'mat.steel.green' }, params: [len('width', 'Length', 5, 1, 120, 0.5), len('height', 'Height', 2, 1, 5, 0.1)] }),
  built('site.rail', 'outdoor', 'Spectator Rail', [5, 0.06], { builderId: 'rail', tags: ['barrier', 'sport'], materials: { body: 'mat.steel.white' }, params: [len('width', 'Length', 5, 1, 120, 0.5), len('height', 'Height', 1.1, 0.8, 1.4, 0.05)] }),
];

import { built, len, scanned } from './types';

export const STORAGE = [
  built('wardrobe', 'storage', 'Wardrobe', [1.2, 0.6], {
    materials: { body: 'mat.wood.oakveneer', handles: 'mat.metal.black' },
    params: [len('width', 'Width', 1.2, 0.8, 3.0), len('height', 'Height', 2.2, 1.8, 2.6)],
  }),
  scanned('tv.unit', 'storage', 'TV Unit', 'modern_wooden_cabinet', [1.6, 0.48, 0.4], {
    params: [len('width', 'Width', 1.6, 1.2, 2.4)],
    surfaceHeight: 0.48,
  }),
  built('bookshelf', 'storage', 'Bookcase', [0.9, 0.32], {
    builderId: 'bookcase',
    materials: { body: 'mat.wood.walnut' },
    params: [len('width', 'Width', 0.9, 0.6, 1.6), len('height', 'Height', 2.0, 1.0, 2.6)],
  }),
  scanned('shelf.cube', 'storage', 'Cube Shelving', 'wooden_display_shelves_01', [1.08, 1.56, 0.37], { yaw: -Math.PI / 2, surfaceHeight: 1.56 }),
  scanned('shelf.painted', 'storage', 'Painted Shelf', 'Shelf_01', [0.95, 1.98, 0.26], {
    materials: { body: 'mat.paint.white' },
    slots: [{ slot: 'body' }],
  }),
  built('shelf.wall', 'storage', 'Wall Shelf', [0.9, 0.22], {
    builderId: 'wallShelf',
    materials: { body: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 0.9, 0.4, 2.0)],
    mount: 'wall',
    mountHeight: 1.45,
    surfaceHeight: 1.49,
  }),
  built('dresser', 'storage', 'Dresser', [1.1, 0.5], {
    builderId: 'drawerChest',
    materials: { body: 'mat.wood.oakveneer', handles: 'mat.metal.brass', legs: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 1.1, 0.5, 1.8), len('height', 'Height', 0.8, 0.7, 1.2)],
    surfaceHeight: 0.8,
  }),
];

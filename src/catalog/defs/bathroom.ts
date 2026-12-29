import { built, len } from './types';

const CHROME = { handles: 'mat.metal.chrome' };

export const BATHROOM = [
  built('toilet', 'bathroom', 'Toilet', [0.4, 0.7], { materials: { body: 'mat.ceramic.white', ...CHROME } }),
  built('sink', 'bathroom', 'Vanity Basin', [0.55, 0.45], {
    builderId: 'vanity',
    materials: { body: 'mat.ceramic.white', front: 'mat.wood.oakveneer', ...CHROME },
    params: [len('width', 'Width', 0.55, 0.45, 1.4)],
    surfaceHeight: 0.85,
  }),
  built('bathtub', 'bathroom', 'Freestanding Bath', [1.7, 0.75], { materials: { body: 'mat.ceramic.white', ...CHROME } }),
  built('shower', 'bathroom', 'Shower', [0.9, 0.9], {
    materials: { body: 'mat.glass.clear', tray: 'mat.ceramic.white', ...CHROME },
    params: [len('width', 'Width', 0.9, 0.8, 1.6), len('depth', 'Depth', 0.9, 0.7, 1.2)],
  }),
  built('towel.rail', 'bathroom', 'Towel Radiator', [0.5, 0.1], {
    builderId: 'towelRail',
    materials: { body: 'mat.metal.chrome', towel: 'mat.fabric.white' },
    mount: 'wall',
    mountHeight: 0.6,
  }),
  built('basin.bowl', 'bathroom', 'Countertop Basin', [0.4, 0.4], { builderId: 'basinBowl', materials: { body: 'mat.ceramic.white' }, mount: 'surface' }),
];

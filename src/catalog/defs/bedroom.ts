import { built, len, scanned } from './types';

const BEDDING = { legs: 'mat.wood.walnut', sheets: 'mat.fabric.white' };

export const BEDROOM = [
  built('bed.double', 'beds', 'Double Bed', [1.6, 2.05], {
    builderId: 'bed',
    materials: { body: 'mat.fabric.sand', duvet: 'mat.fabric.white', throw: 'mat.fabric.olive', ...BEDDING },
    params: [len('width', 'Width', 1.6, 1.4, 2.0), len('depth', 'Length', 2.05, 2.0, 2.25)],
    surfaceHeight: 0.6,
  }),
  built('bed.single', 'beds', 'Single Bed', [1.0, 2.0], {
    builderId: 'bed',
    materials: { body: 'mat.fabric.gray', duvet: 'mat.fabric.white', throw: 'mat.fabric.blue', ...BEDDING },
    params: [len('width', 'Width', 1.0, 0.9, 1.25), len('depth', 'Length', 2.0, 2.0, 2.25)],
    surfaceHeight: 0.6,
  }),
  scanned('bed.gothic', 'beds', 'Carved Bed', 'GothicBed_01', [1.6, 1.6, 2.15], {}),
  built('nightstand', 'beds', 'Nightstand', [0.45, 0.4], {
    materials: { body: 'mat.wood.oakveneer', handles: 'mat.metal.brass', legs: 'mat.wood.oakveneer' },
    surfaceHeight: 0.52,
  }),
  scanned('nightstand.classic', 'beds', 'Classic Nightstand', 'ClassicNightstand_01', [0.5, 0.6, 0.38], { surfaceHeight: 0.6 }),
];

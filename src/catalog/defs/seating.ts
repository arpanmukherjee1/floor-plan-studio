import { built, len, scanned } from './types';

const UPHOLSTERED = { legs: 'mat.wood.walnut' };

export const SEATING = [
  built('sofa.3seat', 'seating', '3-Seat Sofa', [2.1, 0.9], {
    builderId: 'sofa',
    materials: { body: 'mat.fabric.gray', pillows: 'mat.fabric.rust', ...UPHOLSTERED },
    params: [len('width', 'Width', 2.1, 1.6, 2.8), len('depth', 'Depth', 0.9, 0.8, 1.05)],
    surfaceHeight: 0.44,
  }),
  built('sofa.2seat', 'seating', '2-Seat Sofa', [1.5, 0.9], {
    builderId: 'sofa',
    materials: { body: 'mat.fabric.blue', pillows: 'mat.fabric.cream', ...UPHOLSTERED },
    params: [len('width', 'Width', 1.5, 1.2, 1.9)],
    surfaceHeight: 0.44,
  }),
  built('sofa.corner', 'seating', 'Corner Sofa', [2.8, 1.7], {
    builderId: 'cornerSofa',
    materials: { body: 'mat.fabric.sand', pillows: 'mat.fabric.olive', legs: 'mat.metal.black' },
    params: [len('width', 'Width', 2.8, 2.4, 3.6), len('depth', 'Depth', 1.7, 1.5, 2.1)],
    surfaceHeight: 0.44,
  }),
  scanned('sofa.chesterfield', 'seating', 'Chesterfield Sofa', 'sofa_02', [1.81, 0.71, 0.82], {
    materials: { body: 'mat.lacquer.black', legs: 'mat.wood.walnut' },
    params: [len('width', 'Width', 1.81, 1.6, 2.2)],
    slots: [{ slot: 'legs', vivid: 0.76, lighter: 0.055 }, { slot: 'body' }],
    surfaceHeight: 0.41,
  }),
  scanned('sofa.french', 'seating', 'French Sofa', 'Sofa_01', [1.9, 0.96, 0.8], {
    materials: { body: 'mat.fabric.cream' },
    params: [len('width', 'Width', 1.9, 1.6, 2.2)],
    slots: [{ slot: 'body', lighter: 0.3 }],
    surfaceHeight: 0.46,
  }),
  scanned('sofa.heritage', 'seating', 'Heritage Leather Sofa', 'sofa_03', [2.5, 1.03, 0.93], { surfaceHeight: 0.48 }),
  scanned('armchair', 'seating', 'Armchair', 'modern_arm_chair_01', [0.78, 0.92, 0.88], {
    materials: { body: 'mat.leather.brown', legs: 'mat.wood.oakveneer' },
    slots: [{ slot: 'body', material: 'pillow' }, { slot: 'legs', material: 'legs' }],
    surfaceHeight: 0.42,
  }),
  built('armchair.tub', 'seating', 'Tub Chair', [0.8, 0.8], {
    builderId: 'tubChair',
    materials: { body: 'mat.fabric.cream', legs: 'mat.wood.black' },
    surfaceHeight: 0.45,
  }),
  scanned('armchair.lounge', 'seating', 'Lounge Chair', 'mid_century_lounge_chair', [0.86, 1.0, 1.0], {}),
  scanned('armchair.french', 'seating', 'French Armchair', 'ArmChair_01', [0.72, 0.96, 0.7], {
    materials: { body: 'mat.fabric.gray' },
    slots: [{ slot: 'body', lighter: 0.3 }],
  }),
  built('ottoman', 'seating', 'Ottoman', [0.6, 0.6], {
    builderId: 'pouf',
    materials: { body: 'mat.fabric.cream', ...UPHOLSTERED },
    params: [len('width', 'Width', 0.6, 0.4, 1.4), len('depth', 'Depth', 0.6, 0.4, 0.9)],
    surfaceHeight: 0.45,
  }),
  scanned('ottoman.leather', 'seating', 'Leather Footstool', 'Ottoman_01', [0.72, 0.46, 0.5], {
    materials: { body: 'mat.leather.brown' },
    slots: [{ slot: 'legs', below: 0.12 }, { slot: 'body' }],
    surfaceHeight: 0.45,
  }),
  built('bench', 'seating', 'Upholstered Bench', [1.2, 0.42], {
    materials: { body: 'mat.fabric.cream', legs: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 1.2, 0.8, 1.8)],
    surfaceHeight: 0.47,
  }),
];

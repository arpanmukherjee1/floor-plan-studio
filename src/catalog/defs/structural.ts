import { built, len } from './types';

export const STRUCTURAL = [
  built('column', 'structural', 'Column', [0.4, 0.4], {
    materials: { body: 'mat.plaster.stucco' },
    params: [len('width', 'Width', 0.4, 0.2, 0.8), len('depth', 'Depth', 0.4, 0.2, 0.8), len('height', 'Height', 2.7, 2.0, 4.0)],
  }),
  built('stairs', 'structural', 'Stairs', [1.0, 2.4], {
    materials: { body: 'mat.lacquer.white', treads: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 1.0, 0.7, 2.0), len('depth', 'Length', 2.4, 2.0, 5.0), len('rise', 'Rise', 2.7, 0.4, 4.0)],
  }),
  built('stairs.open', 'structural', 'Floating Stairs', [1.0, 3.4], {
    builderId: 'openStairs',
    materials: { treads: 'mat.wood.oakveneer', body: 'mat.metal.black', handles: 'mat.metal.black', glass: 'mat.glass.clear' },
    params: [len('width', 'Width', 1.0, 0.7, 2.0), len('depth', 'Length', 3.4, 2.4, 5.0), len('rise', 'Rise', 2.7, 0.4, 4.0)],
  }),
  built('railing', 'structural', 'Glass Railing', [1.2, 0.08], {
    materials: { body: 'mat.metal.steel', glass: 'mat.glass.clear' },
    params: [len('width', 'Width', 1.2, 0.6, 6.0), len('height', 'Height', 1.0, 0.8, 1.2)],
  }),
];

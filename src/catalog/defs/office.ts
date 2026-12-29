import { built, len, scanned } from './types';

export const OFFICE = [
  built('desk', 'office', 'Desk', [1.4, 0.7], {
    materials: { body: 'mat.wood.oakveneer', legs: 'mat.metal.black', handles: 'mat.metal.black' },
    params: [len('width', 'Width', 1.4, 1.0, 2.0)],
    surfaceHeight: 0.74,
  }),
  scanned('desk.metal', 'office', 'Steel Office Desk', 'metal_office_desk', [1.6, 0.76, 0.78], { surfaceHeight: 0.76 }),
  built('office.chair', 'office', 'Office Chair', [0.6, 0.6], { builderId: 'officeChair', materials: { body: 'mat.fabric.charcoal', legs: 'mat.metal.black' } }),
  built('filing.cabinet', 'office', 'Filing Cabinet', [0.45, 0.6], {
    builderId: 'filingCabinet',
    materials: { body: 'mat.metal.black', handles: 'mat.metal.steel' },
    surfaceHeight: 0.7,
  }),
  built('desk.set', 'office', 'Notebook and Pencils', [0.4, 0.24], { builderId: 'deskSet', materials: { body: 'mat.leather.brown', legs: 'mat.metal.black' }, mount: 'surface' }),

  built('tv', 'electronics', 'TV on Stand', [1.23, 0.25], { materials: { body: 'mat.metal.black' }, params: [len('width', 'Width', 1.23, 0.7, 1.9)], mount: 'surface' }),
  built('tv.wall', 'electronics', 'Wall TV', [1.45, 0.06], {
    builderId: 'wallTv',
    materials: { body: 'mat.metal.black' },
    params: [len('width', 'Width', 1.45, 0.9, 2.2)],
    mount: 'wall',
    mountHeight: 0.85,
  }),
  scanned('tv.retro', 'electronics', 'Retro TV', 'Television_01', [0.56, 0.43, 0.42], { mount: 'surface' }),
  built('laptop', 'electronics', 'Laptop', [0.32, 0.3], { materials: { body: 'mat.metal.steel' }, mount: 'surface' }),
  scanned('laptop.retro', 'electronics', 'Retro Laptop', 'classic_laptop', [0.34, 0.28, 0.26], { mount: 'surface' }),
  built('monitor', 'electronics', 'Monitor', [0.62, 0.22], { materials: { body: 'mat.metal.black', legs: 'mat.metal.steel' }, params: [len('width', 'Width', 0.62, 0.5, 0.9)], mount: 'surface' }),
  built('speaker', 'electronics', 'Floor Speaker', [0.2, 0.28], { materials: { body: 'mat.wood.walnut' }, params: [len('height', 'Height', 0.95, 0.3, 1.2)] }),
];

import { built, len, scanned } from './types';

const QUARTER = Math.PI / 2;

export const TABLES = [
  scanned('coffee.table', 'tables', 'Coffee Table', 'modern_coffee_table_01', [1.1, 0.38, 0.6], {
    yaw: QUARTER,
    params: [len('width', 'Width', 1.1, 0.7, 1.6)],
    surfaceHeight: 0.38,
  }),
  scanned('coffee.table.round', 'tables', 'Round Marble Coffee Table', 'coffee_table_round_01', [0.95, 0.38, 0.95], {
    materials: { body: 'mat.stone.marble', legs: 'mat.metal.black' },
    slots: [{ slot: 'legs', darker: 0.45 }, { slot: 'body', use: 'mat.stone.marble' }],
    surfaceHeight: 0.38,
  }),
  built('coffee.table.nest', 'tables', 'Nesting Tables', [1.15, 0.75], {
    builderId: 'nestingTables',
    materials: { body: 'mat.wood.walnut', legs: 'mat.metal.brass' },
    surfaceHeight: 0.4,
  }),
  scanned('side.table', 'tables', 'Side Table', 'side_table_01', [0.5, 0.52, 0.42], {
    materials: { body: 'mat.wood.oakveneer' },
    slots: [{ slot: 'body' }],
    surfaceHeight: 0.52,
  }),
  built('side.table.round', 'tables', 'Pedestal Side Table', [0.42, 0.42], {
    builderId: 'pedestalTable',
    materials: { body: 'mat.stone.marble', legs: 'mat.metal.brass' },
    params: [len('height', 'Height', 0.55, 0.4, 1.05)],
    surfaceHeight: 0.55,
  }),
  built('console.table', 'tables', 'Console Table', [1.2, 0.4], {
    builderId: 'consoleTable',
    materials: { body: 'mat.wood.oakveneer', legs: 'mat.metal.black' },
    params: [len('width', 'Width', 1.2, 0.8, 1.8)],
    surfaceHeight: 0.8,
  }),
  scanned('console.classic', 'tables', 'Carved Console', 'ClassicConsole_01', [1.4, 0.86, 0.5], { surfaceHeight: 0.86 }),

  built('dining.table', 'dining', 'Dining Table', [1.6, 0.9], {
    builderId: 'diningTable',
    materials: { body: 'mat.wood.oakveneer', legs: 'mat.wood.oakveneer' },
    params: [len('width', 'Width', 1.6, 1.0, 2.6), len('depth', 'Depth', 0.9, 0.8, 1.1)],
    surfaceHeight: 0.75,
  }),
  scanned('dining.table.round', 'dining', 'Round Dining Table', 'round_wooden_table_01', [1.2, 0.76, 1.2], {
    materials: { body: 'mat.wood.walnut' },
    slots: [{ slot: 'body' }],
    surfaceHeight: 0.76,
  }),
  scanned('dining.table.cloth', 'dining', 'Table with Tablecloth', 'dining_table', [1.8, 0.76, 1.1], { surfaceHeight: 0.74 }),
  built('dining.chair', 'dining', 'Dining Chair', [0.45, 0.5], {
    builderId: 'woodChair',
    materials: { body: 'mat.fabric.cream', legs: 'mat.wood.walnut' },
    surfaceHeight: 0.47,
  }),
  scanned('dining.chair.leather', 'dining', 'Tufted Leather Chair', 'dining_chair_02', [0.44, 0.97, 0.57], {
    materials: { body: 'mat.leather.brown' },
    slots: [{ slot: 'legs', below: 0.4 }, { slot: 'body' }],
  }),
  scanned('bar.stool', 'dining', 'Bar Stool', 'bar_chair_round_01', [0.42, 0.74, 0.43], { surfaceHeight: 0.66 }),
];

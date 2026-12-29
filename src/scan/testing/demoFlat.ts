/**
 * A furnished two-room flat made of boxes, used by the simulated walk. World metres: x right, y up, z down
 * the plan, floor at y = 0. The numbers below are the ground truth the tests compare against.
 */

export const DEMO = {
  height: 2.6,
  partition: 0.12,
  outerWall: 0.2,
  /** Clear inside sizes. */
  living: { x0: 0, x1: 5, z0: 0, z1: 4.2 },
  bedroom: { x0: 5.12, x1: 8.52, z0: 0, z1: 4.2 },
  openings: [
    { kind: 'door', wall: 'south', from: 0.6, to: 1.5, bottom: 0, top: 2.1 },
    { kind: 'door', wall: 'partition', from: 3.0, to: 3.85, bottom: 0, top: 2.05 },
    { kind: 'window', wall: 'north', from: 1.6, to: 3.4, bottom: 0.95, top: 2.1 },
    { kind: 'window', wall: 'north', from: 6.1, to: 7.5, bottom: 0.95, top: 2.1 },
  ],
  furniture: [
    { id: 'sofa.3seat', x: 0.47, z: 2.3, facing: '+x' },
    { id: 'coffee.table', x: 1.7, z: 2.3, facing: '+x' },
    { id: 'tv.unit', x: 4.78, z: 1.9, facing: '-x' },
    { id: 'dining.table', x: 3.1, z: 0.85, facing: '+z' },
    { id: 'bookshelf', x: 4.3, z: 4.02, facing: '-z' },
    { id: 'bed.double', x: 7.46, z: 1.75, facing: '-x' },
    { id: 'nightstand', x: 8.3, z: 2.9, facing: '-x' },
    { id: 'wardrobe', x: 6.9, z: 3.88, facing: '-z' },
  ],
} as const;

export type SurfaceLook = 'paint' | 'ceiling' | 'planks' | 'fabric' | 'wood' | 'gloss';

export interface Box {
  min: [number, number, number];
  max: [number, number, number];
  color: [number, number, number]; // sRGB 0..255
  look: SurfaceLook;
}

export const WALL: Box['color'] = [236, 231, 220];
const SAGE: Box['color'] = [150, 166, 141];
export const OAK: Box['color'] = [184, 151, 111]; // mat.wood.oakveneer
const WALNUT: Box['color'] = [96, 63, 45];
const LINEN: Box['color'] = [139, 143, 148];
const SHEET: Box['color'] = [232, 226, 214];
export const WHITE: Box['color'] = [240, 239, 236];

export function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: Box['color'], look: SurfaceLook): Box {
  return { min: [x0, y0, z0], max: [x1, y1, z1], color, look };
}

/** A wall along x or z between `a` and `b`, with its openings cut out. */
function wall(name: string, axis: 'x' | 'z', a: number, b: number, near: number, far: number, color = WALL): Box[] {
  const H = DEMO.height;
  const put = (u0: number, u1: number, y0: number, y1: number) =>
    axis === 'x' ? box(u0, u1, y0, y1, near, far, color, 'paint') : box(near, far, y0, y1, u0, u1, color, 'paint');
  const out: Box[] = [];
  let at = a;
  for (const o of DEMO.openings.filter((o) => o.wall === name).sort((p, q) => p.from - q.from)) {
    out.push(put(at, o.from, 0, H), put(o.from, o.to, o.top, H));
    if (o.bottom > 0) out.push(put(o.from, o.to, 0, o.bottom));
    at = o.to;
  }
  out.push(put(at, b, 0, H));
  return out;
}

type Local = [x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: Box['color'], look: SurfaceLook];

/** Parts of each piece around its own centre, front towards +z. */
const PIECES: Record<string, Local[]> = {
  'sofa.3seat': [
    [-1.05, 1.05, 0.08, 0.44, -0.45, 0.45, LINEN, 'fabric'],
    [-1.05, 1.05, 0.44, 0.84, -0.45, -0.22, LINEN, 'fabric'],
    [-1.05, -0.85, 0.44, 0.62, -0.22, 0.45, LINEN, 'fabric'],
    [0.85, 1.05, 0.44, 0.62, -0.22, 0.45, LINEN, 'fabric'],
  ],
  'coffee.table': table(1.1, 0.6, 0.42, WALNUT),
  'dining.table': table(1.6, 0.9, 0.75, OAK),
  'tv.unit': [[-0.8, 0.8, 0.02, 0.5, -0.2, 0.2, [44, 44, 46], 'gloss']],
  bookshelf: [[-0.45, 0.45, 0, 1.8, -0.16, 0.16, WALNUT, 'wood']],
  'bed.double': [
    [-0.8, 0.8, 0.05, 0.34, -1.02, 1.02, OAK, 'wood'],
    [-0.78, 0.78, 0.34, 0.54, -0.95, 1.0, SHEET, 'fabric'],
    [-0.8, 0.8, 0.34, 1.0, -1.02, -0.95, OAK, 'wood'],
    [-0.7, -0.08, 0.54, 0.66, -0.92, -0.55, WHITE, 'fabric'],
    [0.08, 0.7, 0.54, 0.66, -0.92, -0.55, WHITE, 'fabric'],
  ],
  nightstand: [[-0.22, 0.22, 0, 0.5, -0.2, 0.2, OAK, 'wood']],
  wardrobe: [[-0.8, 0.8, 0, 2.05, -0.3, 0.3, WHITE, 'gloss']],
  // the rest only stands in the test flats (testFlats.ts)
  'bed.single': [
    [-0.45, 0.45, 0.05, 0.5, -1, 1, SHEET, 'fabric'],
    [-0.45, 0.45, 0.5, 0.95, -1, -0.94, OAK, 'wood'],
  ],
  desk: table(1.4, 0.7, 0.74, OAK),
  'kitchen.counter': [[-1.05, 1.05, 0, 0.9, -0.3, 0.3, WHITE, 'gloss']],
  fridge: [[-0.3, 0.3, 0, 1.85, -0.32, 0.32, WHITE, 'gloss']],
  toilet: [
    [-0.19, 0.19, 0, 0.42, -0.14, 0.34, WHITE, 'gloss'],
    [-0.19, 0.19, 0, 0.8, -0.34, -0.14, WHITE, 'gloss'],
  ],
  bathtub: [
    [-0.85, 0.85, 0, 0.35, -0.37, 0.37, WHITE, 'gloss'],
    [-0.85, 0.85, 0.35, 0.56, -0.37, -0.3, WHITE, 'gloss'],
    [-0.85, 0.85, 0.35, 0.56, 0.3, 0.37, WHITE, 'gloss'],
    [-0.85, -0.78, 0.35, 0.56, -0.3, 0.3, WHITE, 'gloss'],
    [0.78, 0.85, 0.35, 0.56, -0.3, 0.3, WHITE, 'gloss'],
  ],
};

function table(w: number, d: number, h: number, color: Box['color']): Local[] {
  const leg = (sx: number, sz: number): Local => {
    const x = sx * (w / 2 - 0.05);
    const z = sz * (d / 2 - 0.05);
    return [x - 0.03, x + 0.03, 0, h - 0.04, z - 0.03, z + 0.03, color, 'wood'];
  };
  return [[-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, color, 'wood'], leg(-1, -1), leg(1, -1), leg(-1, 1), leg(1, 1)];
}

export interface Piece {
  id: string;
  x: number;
  z: number;
  facing: '+z' | '-z' | '+x' | '-x';
}

export function placed({ id, x, z, facing }: Piece): Box[] {
  // quarter turns only: local (lx, lz) -> world, front (+z) towards `facing`
  const turn = ({ '+z': [1, 0], '-z': [-1, 0], '+x': [0, 1], '-x': [0, -1] } as const)[facing];
  const at = (lx: number, lz: number) => [x + lx * turn[0] + lz * turn[1], z + lz * turn[0] - lx * turn[1]];
  return PIECES[id].map(([x0, x1, y0, y1, z0, z1, color, look]) => {
    const [ax, az] = at(x0, z0);
    const [bx, bz] = at(x1, z1);
    return box(Math.min(ax, bx), Math.max(ax, bx), y0, y1, Math.min(az, bz), Math.max(az, bz), color, look);
  });
}

export function demoFlatBoxes(): Box[] {
  const { living: L, bedroom: B, outerWall: T, height: H } = DEMO;
  return [
    box(L.x0 - T, B.x1 + T, -0.2, 0, L.z0 - T, L.z1 + 1.8, OAK, 'planks'),
    box(L.x0 - T, B.x1 + T, H, H + 0.2, L.z0 - T, L.z1 + 1.8, WHITE, 'ceiling'),
    ...wall('north', 'x', L.x0 - T, B.x1 + T, L.z0 - T, L.z0),
    ...wall('south', 'x', L.x0 - T, B.x1 + T, L.z1, L.z1 + T),
    ...wall('west', 'z', L.z0, L.z1, L.x0 - T, L.x0),
    ...wall('partition', 'z', L.z0, L.z1, L.x1, B.x0),
    ...wall('east', 'z', L.z0, L.z1, B.x1, B.x1 + T, SAGE),
    // hallway seen through the front door
    box(L.x0 - T, B.x1 + T, 0, H, L.z1 + 1.6, L.z1 + 1.8, WALL, 'paint'),
    ...DEMO.furniture.flatMap(placed),
  ];
}

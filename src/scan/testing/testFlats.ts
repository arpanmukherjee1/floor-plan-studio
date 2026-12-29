import type { Vec2 } from '../../types/model';
import { box, OAK, placed, WALL, WHITE, type Box, type Piece } from './demoFlat';
import type { Station, Walk } from './demoWalk';

/**
 * Harder flats than the demo, to measure scanToPlan with (accuracy.test.ts): rooms off a corridor, door leaves
 * standing open or shut, furniture hiding corners. World metres, floor at 0; x right, z down the plan.
 */

export interface TestOpening {
  kind: 'door' | 'window' | 'opening';
  /** Along the wall's axis. */
  from: number;
  to: number;
  bottom: number;
  top: number;
  /** Doors: 'shut', or standing open at a right angle into the room on the + or - side of the wall. */
  leaf?: 'shut' | '+' | '-';
  /** Windows: the pane was seen as a surface, as phones often do with blinds or dirty glass. */
  solid?: boolean;
}

export interface TestWall {
  axis: 'x' | 'z';
  /** Centreline position across the axis, and extent along it. */
  at: number;
  from: number;
  to: number;
  thickness: number;
  openings?: TestOpening[];
}

export interface TestFlat {
  name: string;
  height: number;
  walls: TestWall[];
  /** Clear inside outline of every room. */
  rooms: { name: string; corners: [number, number][] }[];
  furniture: Piece[];
  /** Floor and ceiling reach this far, e.g. to a hallway outside the front door. */
  slab: [x0: number, x1: number, z0: number, z1: number];
  stations: Station[];
  turn: number;
}

const rect = (name: string, x0: number, x1: number, z0: number, z1: number) => ({ name, corners: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as [number, number][] });
const door = (from: number, leaf?: TestOpening['leaf'], width = 0.85): TestOpening => ({ kind: 'door', from, to: from + width, bottom: 0, top: 2.05, leaf });
const window = (from: number, to: number, solid = false, bottom = 0.9): TestOpening => ({ kind: 'window', from, to, bottom, top: 2.15, solid });

/** L-shaped living room and kitchen; a bookcase and a fridge stand in its corners. */
export const L_ROOM: TestFlat = {
  name: 'L-shaped room, 23 degrees',
  height: 2.48,
  turn: (23 * Math.PI) / 180,
  slab: [-0.2, 6.4, -0.2, 6.8],
  walls: [
    { axis: 'x', at: -0.1, from: -0.1, to: 6.3, thickness: 0.2, openings: [window(1.2, 2.8), window(4.4, 5.6, true)] },
    { axis: 'z', at: 6.3, from: -0.1, to: 3.3, thickness: 0.2 },
    { axis: 'x', at: 3.3, from: 3.5, to: 6.3, thickness: 0.2 },
    { axis: 'z', at: 3.5, from: 3.3, to: 5.5, thickness: 0.2 },
    { axis: 'x', at: 5.5, from: -0.1, to: 3.5, thickness: 0.2, openings: [door(2.2, '-')] },
    { axis: 'z', at: -0.1, from: -0.1, to: 5.5, thickness: 0.2, openings: [window(3.4, 4.6)] },
  ],
  rooms: [{ name: 'Living', corners: [[0, 0], [6.2, 0], [6.2, 3.2], [3.4, 3.2], [3.4, 5.4], [0, 5.4]] }],
  furniture: [
    { id: 'sofa.3seat', x: 0.46, z: 2.1, facing: '+x' },
    { id: 'coffee.table', x: 1.6, z: 2.1, facing: '+x' },
    { id: 'dining.table', x: 4.6, z: 1.25, facing: '+z' },
    { id: 'kitchen.counter', x: 4.49, z: 2.89, facing: '-z' },
    { id: 'fridge', x: 5.87, z: 2.87, facing: '-z' },
    { id: 'bookshelf', x: 0.46, z: 5.23, facing: '-z' },
  ],
  stations: [
    { x: 2.6, z: 1.9, from: 180, to: 540 },
    { x: 3.6, z: 1.6, from: 180, to: 400 },
    { x: 5.3, z: 2.1, from: 40, to: 330 },
    { x: 2.7, z: 3.1, from: 270, to: 60 },
    { x: 1.6, z: 3.9, from: 90, to: 440 },
  ],
};

/** Three rooms along a corridor. One door stands open, one is shut, one frame has no door. */
export const CORRIDOR_FLAT: TestFlat = {
  name: 'three rooms and a corridor',
  height: 2.62,
  turn: (-31 * Math.PI) / 180,
  slab: [-0.25, 10.2, -0.25, 6.9],
  walls: [
    { axis: 'x', at: -0.1, from: -0.1, to: 9.74, thickness: 0.2, openings: [window(0.9, 2.5), window(4.7, 5.4, true, 1.3), window(7.2, 8.8)] },
    { axis: 'x', at: 3.87, from: -0.1, to: 9.74, thickness: 0.14, openings: [door(2.4, '-'), door(4.6, 'shut', 0.8), door(6.9)] },
    { axis: 'x', at: 5.24, from: -0.1, to: 9.74, thickness: 0.2, openings: [door(8.3, undefined, 0.95)] },
    { axis: 'z', at: -0.1, from: -0.1, to: 5.24, thickness: 0.2 },
    { axis: 'z', at: 3.66, from: -0.1, to: 3.87, thickness: 0.12 },
    { axis: 'z', at: 6.18, from: -0.1, to: 3.87, thickness: 0.12 },
    { axis: 'z', at: 9.74, from: -0.1, to: 5.24, thickness: 0.2 },
  ],
  rooms: [
    rect('Bedroom', 0, 3.6, 0, 3.8),
    rect('Bathroom', 3.72, 6.12, 0, 3.8),
    rect('Study', 6.24, 9.64, 0, 3.8),
    rect('Corridor', 0, 9.64, 3.94, 5.14),
  ],
  furniture: [
    { id: 'bed.double', x: 1.03, z: 1.6, facing: '+x' },
    { id: 'wardrobe', x: 3.29, z: 0.82, facing: '-x' },
    { id: 'bathtub', x: 4.1, z: 0.88, facing: '+x' },
    { id: 'toilet', x: 5.77, z: 1.6, facing: '-x' },
    { id: 'desk', x: 9.28, z: 1.5, facing: '-x' },
    { id: 'bed.single', x: 6.7, z: 1.02, facing: '+z' },
  ],
  stations: [
    { x: 5, z: 4.55, from: 90, to: 450 },
    { x: 2.9, z: 4.5, from: 90, to: 400 },
    { x: 2.85, z: 3.2, from: 400, to: 160 },
    { x: 2.4, z: 2.8, from: 160, to: 500 },
    { x: 2.85, z: 3.2, from: 0, to: 10 },
    { x: 2.9, z: 4.5, from: 10, to: 90 },
    { x: 5, z: 4.55, from: 90, to: 170 },
    { x: 5, z: 3.1, from: 170, to: 530 }, // through the bathroom door, then closed behind
    { x: 5, z: 1.9, from: 170, to: 530 },
    { x: 5, z: 4.55, from: 90, to: 90 },
    { x: 7.3, z: 4.5, from: 90, to: 200 },
    { x: 7.4, z: 3, from: 180, to: 540 },
    { x: 8.2, z: 2.4, from: 180, to: 540 },
    { x: 7.35, z: 4.5, from: 0, to: 90 },
    { x: 8.7, z: 4.4, from: 90, to: 450 },
  ],
};

function wallBoxes(w: TestWall, height: number): Box[] {
  const [near, far] = [w.at - w.thickness / 2, w.at + w.thickness / 2];
  const put = (u0: number, u1: number, y0: number, y1: number, v0 = near, v1 = far, color = WALL) =>
    w.axis === 'x' ? box(u0, u1, y0, y1, v0, v1, color, 'paint') : box(v0, v1, y0, y1, u0, u1, color, 'paint');
  const out: Box[] = [];
  let at = w.from - w.thickness / 2;
  for (const o of w.openings ?? []) {
    out.push(put(at, o.from, 0, height), put(o.from, o.to, o.top, height));
    if (o.bottom > 0) out.push(put(o.from, o.to, 0, o.bottom));
    at = o.to;
    if (o.kind === 'door' && o.leaf) {
      // casing on both sides, then the leaf: almost flush with the - side when shut
      for (const [v0, v1] of [[near - 0.015, near], [far, far + 0.015]])
        out.push(put(o.from - 0.07, o.from, 0, o.top + 0.07, v0, v1, WHITE), put(o.to, o.to + 0.07, 0, o.top + 0.07, v0, v1, WHITE), put(o.from, o.to, o.top, o.top + 0.07, v0, v1, WHITE));
      const wide = o.to - o.from;
      if (o.leaf === 'shut') out.push(put(o.from, o.to, 0, o.top, near + 0.01, near + 0.05, OAK));
      else if (o.leaf === '+') out.push(put(o.from, o.from + 0.04, 0, o.top, far, far + wide, OAK));
      else out.push(put(o.from, o.from + 0.04, 0, o.top, near - wide, near, OAK));
    }
    if (o.kind === 'window') {
      const mid = (o.from + o.to) / 2;
      out.push(put(mid - 0.03, mid + 0.03, o.bottom, o.top, w.at - 0.03, w.at + 0.03, WHITE));
      if (o.solid) out.push(put(o.from, o.to, o.bottom, o.top, w.at - 0.01, w.at + 0.01, WHITE));
    }
  }
  out.push(put(at, w.to + w.thickness / 2, 0, height));
  return out;
}

export function walkThrough({ walls, furniture, height: H, slab: [x0, x1, z0, z1], stations, turn }: TestFlat, drift?: Walk['drift']): Walk {
  return {
    stations,
    turn,
    drift,
    boxes: [
      box(x0, x1, -0.2, 0, z0, z1, OAK, 'planks'),
      box(x0, x1, H, H + 0.2, z0, z1, WHITE, 'ceiling'),
      ...walls.flatMap((w) => wallBoxes(w, H)),
      // the landing outside the front door
      box(x0, x1, 0, H, z1 - 0.1, z1, WALL, 'paint'),
      ...furniture.flatMap(placed),
    ],
  };
}

/** Middle of every opening in world coordinates. */
export const openingCentre = (w: TestWall, o: TestOpening): Vec2 => {
  const mid = (o.from + o.to) / 2;
  return w.axis === 'x' ? { x: mid, y: w.at } : { x: w.at, y: mid };
};

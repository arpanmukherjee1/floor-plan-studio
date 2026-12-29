import { describe, expect, it } from 'vitest';
import type { Vec2, Vec3, Wall } from '../../types/model';
import { floorOutlines } from './buildingOutline';
import { fenceLayout } from './fence';
import { borderPieces, deckBoards } from './paving';
import { area, boundsOf, offsetPolygon, rect, signedArea } from './polygon';
import { scatter, seeded } from './random';
import { splitIntoRects } from './rectParts';
import { FASCIA_HEIGHT, pitchedRoof } from './roof';

const wall = (x1: number, y1: number, x2: number, y2: number, thickness = 0.2): Wall => ({
  id: `${x1},${y1},${x2},${y2}`,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness,
  height: 2.7,
});
const loop = (pts: [number, number][]) => pts.map((p, i) => wall(...p, ...pts[(i + 1) % pts.length]));
const L: Vec2[] = [
  { x: 0, y: 0 },
  { x: 10, y: 0 },
  { x: 10, y: 6 },
  { x: 4, y: 6 },
  { x: 4, y: 11 },
  { x: 0, y: 11 },
];

function normal(p: Vec3[]): Vec3 {
  const [a, b, c] = p;
  const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
  return { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
}

describe('polygons', () => {
  it('offsets outwards by default and per edge', () => {
    expect(area(offsetPolygon(rect(0, 0, 4, 2), 0.5))).toBeCloseTo(15);
    expect(boundsOf(offsetPolygon(rect(0, 0, 4, 2), [1, 0, 0, 0]))).toEqual({ minX: 0, minY: -1, maxX: 4, maxY: 2 });
  });
});

describe('building outline', () => {
  it('is the outer face of the walls, ignoring partitions', () => {
    const [o] = floorOutlines({ walls: [...loop([[0, 0], [8, 0], [8, 6], [0, 6]]), wall(5, 0, 5, 6, 0.1)] });
    expect(o).toHaveLength(4);
    expect(boundsOf(o).minX).toBeCloseTo(-0.1);
    expect(boundsOf(o).maxY).toBeCloseTo(6.1);
  });
  it('returns detached buildings separately and nothing for loose walls', () => {
    const two = [...loop([[0, 0], [4, 0], [4, 4], [0, 4]]), ...loop([[9, 0], [12, 0], [12, 3], [9, 3]])];
    expect(floorOutlines({ walls: two })).toHaveLength(2);
    expect(floorOutlines({ walls: [wall(0, 0, 5, 0)] })).toHaveLength(0);
  });
});

describe('pitched roof', () => {
  const tan30 = Math.tan(Math.PI / 6);

  it('gable: two slopes, two gable walls, one ridge at the right height', () => {
    const r = pitchedRoof(rect(0, 0, 10, 6), 'gable', 30, 0.5, 3)!;
    expect(r.slopes).toHaveLength(2);
    expect(r.gables).toHaveLength(2);
    expect(r.ridges).toHaveLength(1);
    expect(r.ridges[0][0].y).toBeCloseTo(3 + FASCIA_HEIGHT + 3.5 * tan30);
    expect(r.verges).toHaveLength(4);
  });
  it('hip: four slopes and five ridge/hip lines on a rectangle', () => {
    const r = pitchedRoof(rect(0, 0, 10, 6), 'hip', 30, 0.5, 3)!;
    expect(r.slopes).toHaveLength(4);
    expect(r.gables).toHaveLength(0);
    expect(r.ridges).toHaveLength(5);
    expect(r.eaves).toHaveLength(4);
  });
  it('every slope faces up and starts above the wall top', () => {
    for (const kind of ['gable', 'hip'] as const)
      for (const s of pitchedRoof(L, kind, 35, 0.4, 2.7)!.slopes) {
        expect(normal(s.points).y).toBeGreaterThan(0);
        expect(Math.min(...s.points.map((p) => p.y))).toBeGreaterThanOrEqual(2.7 + FASCIA_HEIGHT - 1e-6);
      }
  });
  it('gable walls face away from the building', () => {
    for (const g of pitchedRoof(rect(0, 0, 10, 6), 'gable', 30, 0.5, 3)!.gables)
      expect(Math.sign(normal(g).x)).toBe(g[0].x > 5 ? 1 : -1);
  });
  it('covers convex plans with slanted walls and refuses non-convex ones', () => {
    const hex = Array.from({ length: 6 }, (_, i) => ({ x: 5 * Math.cos((i * Math.PI) / 3), y: 5 * Math.sin((i * Math.PI) / 3) }));
    expect(pitchedRoof(hex, 'gable', 30, 0.3, 3)!.slopes).toHaveLength(6);
    const dart = [{ x: 0, y: 0 }, { x: 8, y: 1 }, { x: 2, y: 3 }, { x: 1, y: 9 }];
    expect(pitchedRoof(dart, 'hip', 30, 0.3, 3)).toBeNull();
  });
  it('splits an L into a main wing and one joined to it', () => {
    const [main, wing] = splitIntoRects(L);
    expect(main).toMatchObject({ minX: 0, maxX: 10, minY: 0, maxY: 6, ridge: 'x' });
    expect(wing).toMatchObject({ ridge: 'y', joined: 0, minY: 3, maxY: 11 });
  });
});

describe('paving and fences', () => {
  it('deck boards cover the outline apart from the gaps', () => {
    const total = deckBoards(L).reduce((s, b) => s + area(b.outline), 0);
    expect(total / area(L)).toBeGreaterThan(0.93);
    expect(total).toBeLessThan(area(L));
  });
  it('border pieces are oriented stones inside the band', () => {
    const pieces = borderPieces(rect(0, 0, 4, 3), 0, 0.3, 0.6);
    expect(pieces.every((p) => signedArea(p) > 0)).toBe(true);
    expect(pieces.reduce((s, p) => s + area(p), 0)).toBeCloseTo(4.6 * 3.6 - 12, 0);
  });
  it('fences share posts between panels and close loops once', () => {
    const f = fenceLayout([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }], 2);
    expect(f.panels).toHaveLength(3);
    expect(f.posts).toHaveLength(4);
    const box = rect(0, 0, 2, 2);
    expect(fenceLayout([...box, box[0]], 2).posts).toHaveLength(4);
  });
  it('scatter is repeatable and keeps its margin', () => {
    const go = () => scatter(rect(0, 0, 5, 5), 0.5, 0.3, seeded('a'));
    expect(go()).toEqual(go());
    expect(go().length).toBeGreaterThan(60);
    expect(go().every((p) => p.x > 0.2 && p.x < 4.8)).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { faceGrid, subtractSpans, type Rect } from './wallFace';

const area = (cells: Rect[]) => cells.reduce((s, c) => s + (c.x1 - c.x0) * (c.y1 - c.y0), 0);
const face = { x0: 0, x1: 4, y0: 0, y1: 2.7 };

describe('faceGrid', () => {
  it('is one cell for a blank wall', () => {
    expect(faceGrid(face, []).cells).toHaveLength(1);
  });

  it('cuts a door to the floor: three reveal edges', () => {
    const g = faceGrid(face, [{ x0: 1, x1: 2, y0: -0.1, y1: 2.1 }]);
    expect(area(g.cells)).toBeCloseTo(4 * 2.7 - 2.1);
    expect(g.edges).toHaveLength(3);
  });

  it('cuts a window: four reveal edges facing into the hole', () => {
    const g = faceGrid(face, [{ x0: 1, x1: 2, y0: 0.9, y1: 2.1 }]);
    expect(g.edges.map((e) => `${e.nx},${e.ny}`).sort()).toEqual(['-1,0', '0,-1', '0,1', '1,0']);
  });

  it('survives overlapping holes', () => {
    const g = faceGrid(face, [{ x0: 1, x1: 2, y0: 0.9, y1: 2.1 }, { x0: 1.5, x1: 2.5, y0: 0.9, y1: 2.1 }]);
    expect(area(g.cells)).toBeCloseTo(4 * 2.7 - 1.5 * 1.2);
  });
});

it('subtractSpans removes gaps, sorted or not', () => {
  expect(subtractSpans(0, 10, [[6, 7], [2, 3], [9, 12]])).toEqual([[0, 2], [3, 6], [7, 9]]);
});

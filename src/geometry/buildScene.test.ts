import { describe, expect, it } from 'vitest';
import { splitWallIntoBoxes } from './buildScene';
import { resolveCollision, wallCollisionSegments } from './collision';
import type { Opening, Wall } from './../types/model';

describe('splitWallIntoBoxes', () => {
  it('leaves a full-height gap for a door', () => {
    const boxes = splitWallIntoBoxes(4, 2.7, [{ offset: 2, width: 0.9, height: 2.1, sillHeight: 0 }]);
    // [0,1.55] full, lintel [1.55,2.45] above 2.1, [2.45,4] full
    expect(boxes).toHaveLength(3);
    const gapMidCovered = boxes.some((b) => b.along0 < 2 && b.along1 > 2 && b.y0 < 1.0 && b.y1 > 1.0);
    expect(gapMidCovered).toBe(false); // nothing solid at mid-height across the doorway
  });

  it('creates a sill below and lintel above a window', () => {
    const boxes = splitWallIntoBoxes(4, 2.7, [{ offset: 2, width: 1.2, height: 1.2, sillHeight: 0.9 }]);
    expect(boxes).toHaveLength(4);
    expect(boxes.some((b) => b.along0 > 1.3 && b.along1 < 2.7 && b.y0 === 0 && Math.abs(b.y1 - 0.9) < 1e-6)).toBe(true);
  });

  it('returns one box for a blank wall', () => {
    expect(splitWallIntoBoxes(4, 2.7, [])).toHaveLength(1);
  });
});

describe('collision', () => {
  const wall = (id: string, x1: number, y1: number, x2: number, y2: number): Wall => ({
    id,
    start: { x: x1, y: y1 },
    end: { x: x2, y: y2 },
    thickness: 0.1,
    height: 2.7,
  });

  it('pushes a circle out of a wall segment', () => {
    const segs = wallCollisionSegments([wall('w', 0, 0, 4, 0)], []);
    const out = resolveCollision({ x: 2, y: 0.1 }, 0.25, segs);
    expect(out.y).toBeCloseTo(0.3, 4); // radius (0.25) + half thickness (0.05)
  });

  it('lets you pass through a doorway', () => {
    const w = wall('w', 0, 0, 4, 0);
    const door: Opening = { id: 'd', kind: 'door', hostWallId: 'w', offset: 2, width: 1.0, height: 2.1, sillHeight: 0 };
    const segs = wallCollisionSegments([w], [door]);
    // standing in the doorway center -> not pushed
    const out = resolveCollision({ x: 2, y: 0.0 }, 0.25, segs);
    expect(out.x).toBeCloseTo(2, 5);
    expect(out.y).toBeCloseTo(0, 5);
  });

  it('keeps a window solid', () => {
    const w = wall('w', 0, 0, 4, 0);
    const win: Opening = { id: 'win', kind: 'window', hostWallId: 'w', offset: 2, width: 1.0, height: 1.2, sillHeight: 0.9 };
    const segs = wallCollisionSegments([w], [win]);
    const out = resolveCollision({ x: 2, y: 0.1 }, 0.25, segs);
    expect(out.y).toBeCloseTo(0.3, 4); // still blocked
  });
});

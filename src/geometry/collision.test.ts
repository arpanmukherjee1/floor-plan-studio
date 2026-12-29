import { describe, expect, it } from 'vitest';
import { resolveCollision, wallCollisionSegments } from './collision';
import type { Opening, Wall } from '../types/model';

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

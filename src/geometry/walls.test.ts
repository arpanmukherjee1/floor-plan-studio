import { describe, expect, it } from 'vitest';
import type { Wall } from '../types/model';
import { endpointKey, wallConnections, wallLength, wallQuad } from './walls';
import { snapPoint } from './snapping';

const wall = (id: string, x1: number, y1: number, x2: number, y2: number, t = 0.1): Wall => ({
  id,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: t,
  height: 2.7,
});

describe('walls geometry', () => {
  it('computes length', () => {
    expect(wallLength(wall('w', 0, 0, 3, 4))).toBeCloseTo(5, 6);
  });

  it('detects shared junctions', () => {
    const a = wall('a', 0, 0, 4, 0);
    const b = wall('b', 4, 0, 4, 3); // shares (4,0)
    const conn = wallConnections([a, b]);
    expect(conn.get('a')!.end).toBe(true);
    expect(conn.get('a')!.start).toBe(false);
    expect(conn.get('b')!.start).toBe(true);
  });

  it('builds a quad with 4 points', () => {
    const q = wallQuad(wall('a', 0, 0, 4, 0, 0.2), { start: false, end: false });
    expect(q).toHaveLength(8);
    // y extents should be ±0.1 (half of 0.2 thickness)
    const ys = [q[1], q[3], q[5], q[7]];
    expect(Math.max(...ys)).toBeCloseTo(0.1, 6);
    expect(Math.min(...ys)).toBeCloseTo(-0.1, 6);
  });

  it('endpointKey groups coincident points', () => {
    expect(endpointKey({ x: 1.0001, y: 2 })).toBe(endpointKey({ x: 1.0002, y: 2 }));
  });
});

describe('snapping pipeline', () => {
  const ctxBase = {
    walls: [wall('a', 0, 0, 4, 0)],
    gridSize: 0.5,
    snap: { grid: true, endpoint: true, angle: true, angleStepDeg: 15 },
    zoom: 50,
  };

  it('snaps to a nearby endpoint', () => {
    const r = snapPoint({ x: 0.05, y: 0.05 }, ctxBase);
    expect(r.kind).toBe('endpoint');
    expect(r.point).toEqual({ x: 0, y: 0 });
  });

  it('snaps to grid when nothing else matches', () => {
    const r = snapPoint({ x: 2.16, y: 3.34 }, { ...ctxBase, walls: [] });
    expect(r.kind).toBe('grid');
    expect(r.point.x).toBeCloseTo(2, 6);
    expect(r.point.y).toBeCloseTo(3.5, 6);
  });

  it('applies ortho angle snap relative to last point', () => {
    const r = snapPoint(
      { x: 2.9, y: 0.3 },
      { ...ctxBase, walls: [], lastPoint: { x: 0, y: 0 }, ortho: true },
    );
    expect(r.kind).toBe('angle');
    expect(r.point.y).toBeCloseTo(0, 6); // forced horizontal
    expect(r.point.x).toBeCloseTo(3, 6); // length snapped to grid
  });
});

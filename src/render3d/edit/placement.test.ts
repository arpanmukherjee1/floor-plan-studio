import { describe, expect, it } from 'vitest';
import type { Wall } from '../../types/model';
import { facing, footprintsOverlap, mountOnWall, rotationNearWall, sideOf, snapAngle, snapToWalls } from './placement';

const wall = (x1: number, y1: number, x2: number, y2: number): Wall => ({
  id: `${x1}${y1}${x2}${y2}`,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 0.2,
  height: 2.7,
});
// room corner at the origin, interior towards +x +y
const north = wall(0, 0, 5, 0);
const west = wall(0, 4, 0, 0);

describe('snapToWalls', () => {
  it('pulls a nearby item flush to the wall face', () => {
    const p = snapToWalls({ center: { x: 2.5, y: 0.65 }, rotation: 0, w: 2, d: 0.9 }, [north]);
    expect(p.x).toBeCloseTo(2.5);
    expect(p.y).toBeCloseTo(0.1 + 0.45);
  });
  it('fits into a corner', () => {
    const p = snapToWalls({ center: { x: 1.2, y: 0.4 }, rotation: 0, w: 2, d: 0.9 }, [north, west]);
    expect(p.x).toBeCloseTo(1.1);
    expect(p.y).toBeCloseTo(0.55);
  });
  it('leaves an item in the open alone', () => {
    const c = { x: 2.5, y: 2 };
    expect(snapToWalls({ center: c, rotation: 0, w: 1, d: 1 }, [north, west])).toEqual(c);
  });
  it('uses the turned footprint', () => {
    const p = snapToWalls({ center: { x: 2.5, y: 1.2 }, rotation: Math.PI / 2, w: 2, d: 0.9 }, [north]);
    expect(p.y).toBeCloseTo(1.1);
  });
});

describe('walls and facing', () => {
  it('turns the back of a new item to the wall', () => {
    expect(rotationNearWall({ x: 2, y: 0.4 }, 0.9, [north])).toBeCloseTo(0);
    expect(Math.abs(rotationNearWall({ x: 2, y: -0.4 }, 0.9, [north])!)).toBeCloseTo(Math.PI);
    expect(rotationNearWall({ x: 2, y: 2.5 }, 0.9, [north])).toBeNull();
  });
  it('front points along the normal', () => {
    const r = facing({ x: 1, y: 0 });
    // plan rotation r turns local +y (front) into (-sin r, cos r)
    expect(-Math.sin(r)).toBeCloseTo(1);
  });
  it('hangs items on the requested face and inside the wall ends', () => {
    const m = mountOnWall({ x: 0.1, y: 0 }, north, 'left', 1, 0.04);
    expect(m.center.x).toBeCloseTo(0.5);
    expect(m.center.y).toBeCloseTo(0.12);
    expect(m.rotation).toBeCloseTo(0);
  });
  it('tells sides apart', () => {
    expect(sideOf({ x: 1, y: 1 }, north)).toBe('left');
    expect(sideOf({ x: 1, y: -1 }, north)).toBe('right');
  });
});

describe('overlap and angles', () => {
  const a = { center: { x: 0, y: 0 }, rotation: 0, w: 1, d: 1 };
  it('detects overlap but allows touching', () => {
    expect(footprintsOverlap(a, { ...a, center: { x: 0.9, y: 0 } })).toBe(true);
    expect(footprintsOverlap(a, { ...a, center: { x: 1, y: 0 } })).toBe(false);
  });
  it('respects rotation', () => {
    const b = { ...a, center: { x: 1.15, y: 0 } };
    expect(footprintsOverlap(a, b)).toBe(false);
    expect(footprintsOverlap(a, { ...b, rotation: Math.PI / 4 })).toBe(true);
  });
  it('snaps to 15 degrees unless fine', () => {
    expect(snapAngle(0.3, false)).toBeCloseTo(Math.PI / 12);
    expect(snapAngle(0.3, true)).toBeCloseTo((17 * Math.PI) / 180);
  });
});

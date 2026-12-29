import { describe, expect, it } from 'vitest';
import type { Wall } from '../types/model';
import { detectRooms } from './rooms';

let n = 0;
const wall = (x1: number, y1: number, x2: number, y2: number): Wall => ({
  id: `w${n++}`,
  start: { x: x1, y: y1 },
  end: { x: x2, y: y2 },
  thickness: 0.1,
  height: 2.7,
});

function rect(x: number, y: number, w: number, h: number): Wall[] {
  return [
    wall(x, y, x + w, y),
    wall(x + w, y, x + w, y + h),
    wall(x + w, y + h, x, y + h),
    wall(x, y + h, x, y),
  ];
}

describe('detectRooms', () => {
  it('finds a single rectangular room', () => {
    const rooms = detectRooms(rect(0, 0, 4, 3));
    expect(rooms).toHaveLength(1);
    expect(rooms[0].areaSqm).toBeCloseTo(12, 4);
  });

  it('finds two rooms split by a shared/T-junction wall', () => {
    const walls = [
      // outer 8x4
      wall(0, 0, 8, 0),
      wall(8, 0, 8, 4),
      wall(8, 4, 0, 4),
      wall(0, 4, 0, 0),
      // divider at x=4 (endpoints land on the top/bottom walls -> T-split)
      wall(4, 0, 4, 4),
    ];
    const rooms = detectRooms(walls);
    expect(rooms).toHaveLength(2);
    for (const r of rooms) expect(r.areaSqm).toBeCloseTo(16, 3);
  });

  it('returns no rooms for an open (non-closed) shape', () => {
    const walls = [wall(0, 0, 4, 0), wall(4, 0, 4, 3), wall(4, 3, 0, 3)]; // U-shape, not closed
    expect(detectRooms(walls)).toHaveLength(0);
  });

  it('produces CCW boundaries (positive shoelace)', () => {
    const rooms = detectRooms(rect(0, 0, 5, 5));
    const poly = rooms[0].boundary;
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      a += p.x * q.y - q.x * p.y;
    }
    expect(a / 2).toBeGreaterThan(0);
  });
});

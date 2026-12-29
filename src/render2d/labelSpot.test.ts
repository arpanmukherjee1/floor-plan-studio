import { describe, expect, it } from 'vitest';
import { labelSpot } from './labelSpot';

const room = [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 4 }, { x: 0, y: 4 }];

describe('labelSpot', () => {
  it('centres the label in an empty room', () => {
    expect(labelSpot(room, [])).toEqual({ x: 2.5, y: 2 });
  });
  it('moves off furniture', () => {
    const table = { center: { x: 2.5, y: 2 }, halfW: 1, halfD: 0.6 };
    const p = labelSpot(room, [table]);
    expect(Math.abs(p.x - 2.5) > 1 || Math.abs(p.y - 2) > 0.6).toBe(true);
    expect(p.x > 0.5 && p.x < 4.5 && p.y > 0.3 && p.y < 3.7).toBe(true);
  });
});

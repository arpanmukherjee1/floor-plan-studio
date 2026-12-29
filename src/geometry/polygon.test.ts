import { describe, expect, it } from 'vitest';
import { longAxisAngle, pointInPolygon } from './polygon';

const rect = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

describe('polygon', () => {
  it('tests containment', () => {
    expect(pointInPolygon({ x: 1, y: 1 }, rect(3, 2))).toBe(true);
    expect(pointInPolygon({ x: 4, y: 1 }, rect(3, 2))).toBe(false);
  });
  it('finds the long direction', () => {
    expect(longAxisAngle(rect(5, 3))).toBeCloseTo(0);
    expect(longAxisAngle(rect(3, 6))).toBeCloseTo(Math.PI / 2);
    const turned = rect(5, 2).map((p) => ({ x: p.x * 0.8 - p.y * 0.6, y: p.x * 0.6 + p.y * 0.8 }));
    expect(longAxisAngle(turned)).toBeCloseTo(Math.atan2(0.6, 0.8));
  });
});

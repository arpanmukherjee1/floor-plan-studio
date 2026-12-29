import { describe, expect, it } from 'vitest';
import { isNormalMap, isSeamless, reliefFrom, type Pixels } from './pictures';

const picture = (w: number, h: number, grey: (x: number, y: number) => number): Pixels => {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.fill(grey(x, y), (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { data, width: w, height: h };
};

describe('uploaded pictures', () => {
  it('turns a bump into slopes that face away from its top', () => {
    const bump = picture(16, 16, (x, y) => 255 * Math.max(0, 1 - Math.hypot(x - 8, y - 8) / 6));
    const n = reliefFrom(bump, 60);
    const at = (x: number, y: number) => [...n.data.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 3)];
    expect(at(0, 0)).toEqual([128, 128, 255]);
    expect(at(12, 8)[0]).toBeGreaterThan(150); // right flank looks right
    expect(at(4, 8)[0]).toBeLessThan(110);
    expect(at(8, 4)[1]).toBeGreaterThan(150); // upper flank looks up
  });
  it('tells normal maps from photos', () => {
    expect(isNormalMap(picture(8, 8, () => 128))).toBe(false);
    expect(isNormalMap(reliefFrom(picture(8, 8, (x) => (x % 4) * 10)))).toBe(true);
  });
  it('notices joints', () => {
    expect(isSeamless(picture(32, 32, (x, y) => 128 + 60 * Math.sin((x * Math.PI) / 16) + 40 * Math.cos((y * Math.PI) / 16)))).toBe(true);
    expect(isSeamless(picture(32, 32, (x) => x * 8))).toBe(false);
  });
});

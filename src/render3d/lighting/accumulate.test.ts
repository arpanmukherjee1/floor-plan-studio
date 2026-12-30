import { expect, it } from 'vitest';
import { pixelShift } from './accumulate';

it('looks at all parts of the pixel, and at its middle on average', () => {
  const at = Array.from({ length: 16 }, (_, n) => pixelShift(n));
  for (const k of [0, 1]) expect(Math.abs(at.reduce((s, p) => s + p[k], 0) / 16)).toBeLessThan(0.05);
  expect(new Set(at.map(([x, y]) => `${x > 0}${y > 0}`)).size).toBe(4);
  expect(at.flat().every((v) => Math.abs(v) <= 0.5)).toBe(true);
});

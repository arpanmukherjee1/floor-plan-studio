import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { describe, expect, it } from 'vitest';
import { box } from './shapes';

describe('box', () => {
  it.each([[1, 0.02, 0.6, 0.003], [0.5, 0.4, 0.3, 0.05], [0.004, 2, 0.1, 0.01]])('is the rounded box of three.js: %d x %d x %d, %d', (w, h, d, radius) => {
    const r = Math.min(radius, Math.min(w, h, d) * 0.499);
    const [ours, theirs] = [box(w, h, d, radius), new RoundedBoxGeometry(w, h, d, r > 0.012 ? 4 : 2, r)];
    for (const name of ['position', 'normal'] as const) {
      const [a, b] = [ours.attributes[name].array, theirs.attributes[name].array];
      expect(a.length).toBe(b.length);
      expect(Math.max(...Array.from(a, (v, i) => Math.abs(v - b[i])))).toBeLessThan(1e-6);
    }
  });
});

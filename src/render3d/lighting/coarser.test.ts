import { BoxGeometry, SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { coarser } from './coarser';

/** Area of a shape, and the volume it encloses, which is only right if no side is missing or turned. */
function measure({ position: p, index }: ReturnType<typeof coarser>) {
  let [area, volume] = [0, 0];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((j) => p[index[t + k] * 3 + j]));
    const [u, v] = [b.map((x, j) => x - a[j]), c.map((x, j) => x - a[j])];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    area += Math.hypot(...n) / 2;
    volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
  }
  return { area, volume };
}

describe('coarser', () => {
  it('leaves out triangles that are too small to matter, and keeps the shape', () => {
    const ball = coarser(new SphereGeometry(0.5, 128, 96), 0.05);
    expect(ball.index.length / 3).toBeLessThan(128 * 96 * 2 * 0.25);
    const { area, volume } = measure(ball);
    expect(area / Math.PI).toBeGreaterThan(0.93);
    expect(area / Math.PI).toBeLessThan(1.05);
    expect(volume / (Math.PI / 6)).toBeGreaterThan(0.93);
  });

  it('keeps both sides of a board thinner than the grid', () => {
    const { area } = measure(coarser(new BoxGeometry(1, 0.01, 1), 0.05));
    expect(area).toBeGreaterThan(1.99);
  });

  it('remembers the result for a geometry', () => {
    const g = new BoxGeometry();
    expect(coarser(g, 0.05)).toBe(coarser(g, 0.05));
    expect(coarser(g, 0.2)).not.toBe(coarser(g, 0.05));
  });
});

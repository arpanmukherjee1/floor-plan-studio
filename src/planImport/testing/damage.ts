import { drawPrimitives } from '../detect/draw';
import { sample, turn, type Corners, pageToPhoto } from '../detect/straighten';
import type { Raster } from '../types';
import { drawTestPlan, scribble, type DrawStyle, type TestPlan } from './testPlans';

/** Pictures of the test plans, from a clean export to a poor phone photo. */

export const MARGIN = 2;

export function rasterPlan(plan: TestPlan, style: DrawStyle, pixelsPerMetre: number, line = 2): Raster {
  const [w, h] = planSize(plan);
  const sheet = { k: pixelsPerMetre, x: MARGIN * pixelsPerMetre, y: MARGIN * pixelsPerMetre, line };
  const { prims, texts } = drawTestPlan(plan, style, sheet);
  return drawPrimitives([...prims, ...scribble(texts, line)], Math.round((w + 2 * MARGIN) * pixelsPerMetre), Math.round((h + 2 * MARGIN) * pixelsPerMetre));
}

export function planSize(plan: TestPlan): [number, number] {
  const points = plan.walls.flatMap((x) => [x.a, x.b]);
  return [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))];
}

const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

/** Turned a little, unevenly lit, grainy and slightly out of focus. */
export function photograph(p: Raster, { degrees = 3, noise = 14, shadow = 0.45, seed = 7 } = {}): Raster {
  const turned = turn(p, (degrees * Math.PI) / 180, 250);
  const { width: w, height: h, data } = turned;
  const next = random(seed);
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const blurred = (data[i] * 2 + data[Math.max(0, i - 1)] + data[Math.min(data.length - 1, i + 1)] + data[Math.max(0, i - w)] + data[Math.min(data.length - 1, i + w)]) / 6;
      const light = 1 - shadow * (x / w) * (0.4 + (0.6 * y) / h);
      out[i] = Math.max(0, Math.min(255, (30 + blurred * 0.8) * light + (next() + next() + next() - 1.5) * noise));
    }
  return { width: w, height: h, data: out };
}

/** The sheet lying on a dark table, seen at an angle. `q`: where its corners land in the photo. */
export function onTable(p: Raster, width: number, height: number, q: Corners): Raster {
  // the inverse of flattening: look every photo pixel up on the page
  const toPhoto = pageToPhoto(q, p.width, p.height);
  const inverse = (x: number, y: number): [number, number] => {
    let [u, v] = [p.width / 2, p.height / 2];
    for (let i = 0; i < 12; i++) {
      const [fx, fy] = toPhoto(u, v);
      const [ax, ay] = toPhoto(u + 1, v);
      const [bx, by] = toPhoto(u, v + 1);
      const [a, b, c, d] = [ax - fx, bx - fx, ay - fy, by - fy];
      const det = a * d - b * c || 1e-9;
      const [ex, ey] = [x - fx, y - fy];
      u += (d * ex - b * ey) / det;
      v += (a * ey - c * ex) / det;
    }
    return [u, v];
  };
  return sample(p, width, height, inverse, 70);
}

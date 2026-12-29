import { describe, expect, it } from 'vitest';
import { boxCage, catmullClark } from '../../geometry/subdivide';
import { cushionCage } from './cageShapes';
import { sewSeam } from './cageOps';
import { chains, hardEdges, onSurface, pipingCages } from './piping';

const cushion = { ...cushionCage({ w: 0.6, h: 0.16, d: 0.6, crown: 0.4 }), creases: new Set<string>() };
const distance = (p: number[], positions: number[]) => {
  let d = Infinity;
  for (let i = 0; i < positions.length; i += 3) d = Math.min(d, Math.hypot(p[0] - positions[i], p[1] - positions[i + 1], p[2] - positions[i + 2]));
  return d;
};

describe('piping', () => {
  it('finds the two seams around a boxed cushion and follows the smooth surface', () => {
    const runs = chains(hardEdges(cushion));
    expect(runs).toHaveLength(2);
    for (const run of runs) expect(run[0]).toBe(run[run.length - 1]);
    const surface = catmullClark(cushion, 2).positions;
    for (const path of onSurface(cushion, runs, 2)) for (const p of path) expect(distance(p, surface)).toBeLessThan(1e-9);
    expect(pipingCages(cushion, hardEdges(cushion), 2, 0.004)).toHaveLength(2);
  });
  it('uses every edge once', () => {
    const cube = { ...boxCage(), creases: new Set<string>() };
    const runs = chains(hardEdges(cube));
    expect(runs.reduce((n, r) => n + r.length - 1, 0)).toBe(8); // top and bottom, not the upright corners
  });
  it('sews a seam into the padding', () => {
    const cube = { ...boxCage(), creases: new Set<string>() };
    const sewn = sewSeam(cube, ['2_3'], 0.1);
    expect(sewn.creases.has('2_3')).toBe(true);
    expect(sewn.positions[2 * 3 + 1]).toBeLessThan(0.5);
    expect(sewn.positions[0]).toBe(-0.5);
  });
});

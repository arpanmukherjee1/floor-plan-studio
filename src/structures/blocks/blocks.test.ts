import { describe, expect, it } from 'vitest';
import type { NewMarking } from '../layout';
import { Sketch } from '../layout';
import { addFrame, clearHeight, framePositions } from './frame';
import { badmintonLines, basketballLines, footballLines, handballLines, hockeyLines, lapLength, tennisLines, trackLines, volleyballLines } from './markings';
import { parkingMarkings } from './parking';
import { addRacking, rackRows } from './racking';
import { addStand, standHeight, standSeats } from './stands';

/** Size to the outside of the paint. */
const size = (lines: NewMarking[], name?: string) => {
  const pts = lines.filter((l) => !name || l.name === name).flatMap((l) => l.points.map((p) => ({ ...p, r: l.width / 2 })));
  const span = (k: 'x' | 'y') => Math.max(...pts.map((p) => p[k] + p.r)) - Math.min(...pts.map((p) => p[k] - p.r));
  return [span('x'), span('y')];
};
const near = ([a, b]: number[], [x, y]: number[]) => {
  expect(a).toBeCloseTo(x, 2);
  expect(b).toBeCloseTo(y, 2);
};

describe('markings', () => {
  it('draws a football pitch to the Laws of the Game', () => {
    const l = footballLines();
    near(size(l, 'Touch and goal lines'), [105, 68]);
    near(size(l, 'Centre circle'), [18.3, 18.3]);
    const area = l.find((m) => m.name === 'Penalty area')!;
    expect(area.points[0].x).toBeCloseTo(52.5);
    expect(area.points[1].x - area.width / 2).toBeCloseTo(52.5 - 16.5);
    expect(area.points[2].y - area.points[1].y + area.width).toBeCloseTo(40.32);
    expect(l.filter((m) => m.name === 'Corner arc')).toHaveLength(4);
    // the arc stays outside the penalty area
    expect(Math.max(...l.find((m) => m.name === 'Penalty arc')!.points.map((p) => p.x))).toBeLessThan(36.12);
  });
  it('draws courts at their official size', () => {
    near(size(basketballLines(), 'Boundary'), [28.1, 15.1]); // lines lie outside the court
    near(size(tennisLines(), 'Doubles court'), [23.77, 10.97]);
    near(size(volleyballLines(), 'Boundary'), [18, 9]);
    near(size(badmintonLines(), 'Boundary'), [13.4, 6.1]);
    near(size(handballLines(), 'Boundary'), [40, 20]);
    near(size(hockeyLines(), 'Side and back lines'), [91.4, 55]);
    expect(Math.max(...handballLines().flatMap((l) => l.points.map((p) => Math.abs(p.y))))).toBeLessThanOrEqual(10.001);
  });
  it('makes a track of 400 metres', () => {
    expect(lapLength(1)).toBeCloseTo(400, 0);
    expect(lapLength(8) - lapLength(1)).toBeCloseTo(53.03, 1); // the well-known stagger of lane 8
    expect(trackLines(8).filter((l) => l.name.startsWith('400 m start'))).toHaveLength(7);
  });
});

describe('frame', () => {
  it('keeps frames within the bay and the walls', () => {
    const xs = framePositions(59.6, 6, 0.2);
    expect(xs).toHaveLength(11);
    expect(xs[1] - xs[0]).toBeLessThanOrEqual(6);
    expect(xs[0]).toBeCloseTo(-29.6);
  });
  it('fits under a pitched roof', () => {
    const s = new Sketch().storey(6);
    const roofAt = (y: number) => 6 + (10 - Math.abs(y)) * 0.1;
    addFrame(s, { length: 30, width: 20, bay: 6, roofAt, kind: 'portal', steel: 'a', bracing: true, rails: true });
    for (const m of s.members.filter((m) => m.kind !== 'footing')) for (const p of [m.from, m.to]) expect(p.y).toBeLessThan(roofAt(p.z));
    expect(s.members.filter((m) => m.kind === 'column')).toHaveLength(12);
    for (const m of s.members.filter((m) => m.kind === 'footing')) expect(Math.max(m.from.y, m.to.y)).toBeLessThan(0);
    expect(clearHeight({ kind: 'truss', width: 40, innerRows: 1, roofAt: () => 10 })).toBeGreaterThan(8);
  });
});

describe('racking', () => {
  it('leaves an aisle in front of every rack', () => {
    const rows = rackRows(0, 24, 3.2);
    expect(rows.length % 2).toBe(0);
    for (let i = 0; i + 1 < rows.length; i++) if (rows[i].turn === 0 && rows[i + 1].turn === 180) expect(rows[i + 1].y - rows[i].y - 1.1).toBeGreaterThanOrEqual(3.2);
    const s = new Sketch().storey(9);
    expect(addRacking(s, { x0: -25, x1: 25, y0: 0, y1: 24, aisle: 3.2, height: 9, fill: 0.8 })).toBeGreaterThan(1000);
    expect(s.items.every((i) => Math.abs(i.x) + Number(i.params!.width) / 2 <= 25.01)).toBe(true);
  });
});

describe('stands and parking', () => {
  it('raises rows away from the front', () => {
    const s = new Sketch().storey(3);
    const stand = { from: { x: -20, y: -10 }, to: { x: 20, y: -10 }, rows: 10, roof: true };
    addStand(s, stand);
    const steps = s.members.filter((m) => m.kind === 'step');
    expect(steps).toHaveLength(10);
    expect(steps[9].from.z).toBeLessThan(steps[0].from.z);
    expect(steps[9].from.y + steps[9].section.d / 2).toBeCloseTo(standHeight(stand));
    expect(standSeats(stand)).toBeGreaterThan(700);
    // seats face the pitch, which lies towards +y
    for (const i of s.items) expect(Math.cos(i.turn)).toBeCloseTo(1);
  });
  it('fits bays of 2.5 x 5 m', () => {
    const { bays } = parkingMarkings(50, 2, 0);
    expect(bays).toHaveLength(80);
  });
});

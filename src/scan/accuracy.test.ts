import { beforeAll, describe, expect, it } from 'vitest';
import { scanToPlan } from './scanToPlan';
import { damage } from './testing/damage';
import { recordWalk } from './testing/demoScan';
import { measurePlan, type PlanReport } from './testing/measurePlan';
import { CORRIDOR_FLAT, L_ROOM, walkThrough, type TestFlat } from './testing/testFlats';
import type { CaptureMode, RoomScan } from './types';

/**
 * Accuracy on harder flats than the demo, through the real pipeline (noisy depth -> fusion -> mesh -> plan).
 * Limits are in cm and sit a little above what is reached today; tighten them when the conversion improves.
 */

const DRIFT = { metres: 0.02, degrees: 0.12, height: -0.008 }; // per metre walked: a poor phone in a poor light
const EYE = 1.45; // scan space starts at the phone

const cases: { name: string; flat: TestFlat; mode: CaptureMode; corner: number; opening: number }[] = [
  { name: L_ROOM.name, flat: L_ROOM, mode: 'room', corner: 2.5, opening: 6 },
  { name: CORRIDOR_FLAT.name, flat: CORRIDOR_FLAT, mode: 'walkthrough', corner: 4, opening: 11 },
];

describe.each(cases)('$name', ({ flat, mode, corner, opening }) => {
  let scan: RoomScan;
  const walk = walkThrough(flat);
  const measure = (s: RoomScan): PlanReport => measurePlan(flat, walk, scanToPlan(s));
  const openings = flat.walls.flatMap((w) => w.openings ?? []).length;
  beforeAll(async () => void (scan = await recordWalk(walk, mode)), 120_000);

  it('gives closed rooms, every opening and all the furniture', () => {
    const r = measure(scan);
    expect(r).toMatchObject({ rooms: flat.rooms.length, looseEnds: 0, openings, missedOpenings: [], extraOpenings: [], missedFurniture: [], extraFurniture: [] });
    expect(r.cornerMax).toBeLessThan(corner);
    expect(r.sizeMax).toBeLessThan(corner);
    expect(r.height).toBeLessThan(3.5);
    expect(r.openingShiftMax).toBeLessThan(6);
    expect(r.openingWidthMax).toBeLessThan(opening);
    expect(r.furnitureShiftMax).toBeLessThan(8);
  });

  it('manages when nobody looked up at the ceiling', () => {
    const r = measure(damage(scan, { above: 2.4 - EYE }));
    expect(r).toMatchObject({ rooms: flat.rooms.length, looseEnds: 0, extraOpenings: [], missedFurniture: [] });
    expect(r.cornerMax).toBeLessThan(6);
    expect(r.openings).toBeGreaterThanOrEqual(openings - 1); // the shut door needs its frame's top
  });

  it('does not take missed spots for windows', () => {
    const r = measure(damage(scan, { holes: 60 }));
    expect(r).toMatchObject({ rooms: flat.rooms.length, looseEnds: 0, openings });
    expect(r.extraOpenings.length).toBeLessThanOrEqual(1);
    expect(r.cornerMax).toBeLessThan(corner);
  });
});

it('keeps rooms square and closed when tracking drifts 2 cm per metre', async () => {
  const walk = walkThrough(CORRIDOR_FLAT, DRIFT);
  const plan = scanToPlan(await recordWalk(walk, 'walkthrough'));
  const r = measurePlan(CORRIDOR_FLAT, walk, plan);
  expect(r).toMatchObject({ rooms: 4, looseEnds: 0, extraOpenings: [], missedFurniture: [] });
  expect(r.openings).toBeGreaterThanOrEqual(6);
  expect(r.cornerMean).toBeLessThan(12);
  for (const w of plan.walls) expect(Math.min(Math.abs(w.start.x - w.end.x), Math.abs(w.start.y - w.end.y))).toBe(0);
}, 120_000);

import { beforeEach, describe, expect, it } from 'vitest';
import { draftRooms } from '../scan/review/draftOps';
import { getFloor, useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import { createStoreys } from './createStoreys';
import { mergeReading, type PlanReading } from './improve';
import { readLength, readPrintedRatio } from './pdf/readScale';
import { roomLabels, tidy } from './pdf/roomLabels';
import { nameIn, renameRoom, scaleSheet, type Sheet } from './sheet';
import type { FoundPlan, PageText } from './types';
import { toDraft } from './toDraft';
import { FLAT, L_HOUSE, type TestPlan } from './testing/testPlans';

const K = 50; // pixels per metre
const MARGIN = 2;
const px = (v: number) => (v + MARGIN) * K;

/** A sheet as if the plan had been measured without error; `off` makes its scale wrong by that factor. */
function sheetOf(plan: TestPlan, { off = 1, trusted = true, openings = true, names = true } = {}): Sheet {
  const found: FoundPlan = {
    width: 700, height: 600, angle: 0, stairs: [],
    walls: plan.walls.map((w, i) => ({
      start: { x: px(w.a[0]), y: px(w.a[1]) },
      end: { x: px(w.b[0]), y: px(w.b[1]) },
      thickness: w.t * K, confidence: 0.9, style: 'solid',
      openings: openings ? plan.openings.filter((o) => o.wall === i).map((o) => ({ kind: o.kind === 'opening' ? 'gap' : o.kind, from: (o.at - o.width / 2) * K, to: (o.at + o.width / 2) * K, confidence: 0.9 })) : [],
    })),
  };
  const scale = { metresPerPixel: off / K, source: 'guess' as const, reason: 'Guess', trusted };
  const draft = toDraft(found, scale);
  const labels = names ? plan.rooms.map((r) => ({ name: r.name, at: { x: r.at[0] * off, y: r.at[1] * off } })) : [];
  return { id: 's', title: 'Ground floor', titled: true, page: 1, quarters: 0, picture: new Blob(), size: { width: 700, height: 600 }, history: [], empty: false, draft, names: labels, scale };
}
const nothing: PlanReading = { rooms: [], dimensions: [], openings: [], walls: [], furniture: [] };
const X = (m: number) => (px(m) / 700) * 1000;
const Y = (m: number) => (px(m) / 600) * 1000;
const text = (t: string, x = 0, y = 0): PageText => ({ text: t, at: { x, y }, width: t.length * 5, height: 8, angle: 0 });

describe('written lengths', () => {
  it.each([['4200', 4200, undefined], ['4.20', 4.2, 'm'], ['4,20 m', 4.2, 'm'], ['4 200 mm', 4200, 'mm'], ['12\'-6"', 12.5, 'ft'], ['350 cm', 350, 'cm']] as const)('%s', (written, value, unit) => {
    expect(readLength(written)).toEqual({ value, unit });
  });
  it.each(['Kitchen', '1:100', 'A3', '0', '12 m²'])('%s is not one', (written) => expect(readLength(written)).toBeNull());
  it('reads the printed scale', () => {
    expect(readPrintedRatio([text('Scale 1:100 @ A3')])).toMatchObject({ ratio: 100, sheet: 'A3', sure: true });
    expect(readPrintedRatio([text('1:50'), text('1:20'), text('1:50')])).toMatchObject({ ratio: 50, sure: false });
    expect(readPrintedRatio([text('opens 11:30')])).toBeNull();
  });
});

it('reads room names and leaves numbers and notes out', () => {
  expect(tidy('LIVING ROOM')).toBe('Living room');
  expect(roomLabels([text('Kitchen', 0, 0), text('12.4 m²', 0, 12), text('4200', 200, 0)]).map((l) => l.name)).toEqual(['Kitchen']);
});

describe('a sheet', () => {
  it('scales everything but heights', () => {
    const s = sheetOf(FLAT);
    const twice = scaleSheet(s, 2, { source: 'typed', reason: '', trusted: true });
    expect(draftRooms(twice.draft)).toHaveLength(3);
    expect(twice.draft.openings[0].width).toBeCloseTo(s.draft.openings[0].width * 2);
    expect(twice.draft.openings[0].height).toBe(s.draft.openings[0].height);
    expect(twice.scale.metresPerPixel).toBeCloseTo(2 / K);
    expect(draftRooms(twice.draft).map((r) => nameIn(twice.names, r.boundary)).sort()).toEqual(['Bathroom', 'Bedroom', 'Living room']);
  });
  it('renames one room', () => {
    const s = sheetOf(FLAT);
    const [room] = draftRooms(s.draft).filter((r) => nameIn(s.names, r.boundary) === 'Bedroom');
    expect(renameRoom(s.names, room.boundary, 'Study').map((n) => n.name).sort()).toEqual(['Bathroom', 'Living room', 'Study']);
  });
});

describe('what Claude read', () => {
  it('sets the scale from lengths that agree, and ignores the odd one', () => {
    const s = sheetOf(FLAT, { off: 1.3, trusted: false });
    // a little off, as Claude's points are
    const dimensions = [
      { metres: 9, x1: X(0) + 8, y1: Y(-1), x2: X(9) - 6, y2: Y(-1) },
      { metres: 5, x1: X(0) - 5, y1: Y(-1), x2: X(5) + 7, y2: Y(-1) },
      { metres: 7, x1: X(-1), y1: Y(0) + 6, x2: X(-1), y2: Y(7) + 4 },
      { metres: 2, x1: X(0), y1: Y(-1), x2: X(9), y2: Y(-1) },
    ];
    const { edit } = mergeReading(s, { ...nothing, dimensions });
    expect(edit.scale).toMatchObject({ source: 'claude', trusted: true });
    expect(edit.scale.metresPerPixel * K).toBeCloseTo(1, 2);
  });
  it('never moves measured walls or a trusted scale', () => {
    const s = sheetOf(FLAT);
    const { edit } = mergeReading(s, {
      ...nothing,
      dimensions: [{ metres: 20, x1: X(0), y1: Y(-1), x2: X(9), y2: Y(-1) }, { metres: 11, x1: X(0), y1: Y(-1), x2: X(5), y2: Y(-1) }],
      walls: [{ x1: X(0), y1: Y(0.2), x2: X(9), y2: Y(0.2) }],
    });
    expect(edit.draft.walls).toEqual(s.draft.walls);
    expect(edit.scale).toEqual(s.scale);
  });
  it('adds names, openings, furniture and uncertain walls', () => {
    const s = sheetOf(FLAT, { openings: false, names: false });
    const { edit, note } = mergeReading(s, {
      ...nothing,
      rooms: [{ name: 'Bedroom', x: X(7.4), y: Y(1.9) }],
      openings: [{ kind: 'window', x: X(2.4), y: Y(0.15), width: (1.8 * K * 1000) / 700 }, { kind: 'door', x: X(5), y: Y(2.2), width: 57 }, { kind: 'door', x: X(2.5), y: Y(3.5), width: 57 }],
      walls: [{ x1: X(1.5), y1: Y(1), x2: X(3.5), y2: Y(1) }],
      furniture: [{ id: 'bed.double', x: X(7), y: Y(1.3), width: 114, depth: 143, back: 'up' }, { id: 'no.such.thing', x: 500, y: 500, width: 10, depth: 10, back: 'up' }],
    });
    expect(edit.draft.openings.map((o) => o.kind)).toEqual(['window', 'door']); // the third is in no wall
    expect(edit.draft.openings[0].offset).toBeCloseTo(2.4, 1);
    expect(edit.draft.walls.at(-1)).toMatchObject({ include: false });
    expect(edit.draft.items).toHaveLength(1);
    const [bed] = edit.draft.items;
    expect(bed.center.y - bed.size.d / 2).toBeCloseTo(0.17, 1); // its head at the wall
    expect(edit.names.map((n) => n.name)).toEqual(['Bedroom']);
    expect(note).toContain('1 room name');
  });
});

describe('creating storeys', () => {
  const doc = () => useProjectStore.getState().doc;
  const options = { target: 'replace' as const, furnish: false, complete: false, outdoors: false };
  beforeEach(() => {
    useProjectStore.getState().newProject('Test');
    useViewStore.getState().setActiveFloor(doc().building.floors[0].id);
  });

  it('is one undo step, however many pages', () => {
    const before = doc().building.floors.length;
    const ids = createStoreys([sheetOf(FLAT), { ...sheetOf(L_HOUSE), title: 'First floor' }], options);
    const floors = ids.map((id) => getFloor(doc(), id)!);
    expect(floors.map((f) => f.name)).toEqual(['Ground floor', 'First floor']);
    expect(floors.map((f) => f.rooms.length)).toEqual([3, 4]);
    expect(floors[0].rooms.map((r) => r.name).sort()).toEqual(['Bathroom', 'Bedroom', 'Living room']);
    const corner = floors.map((f) => Math.min(...f.walls.map((w) => w.start.x)));
    expect(corner[0]).toBeCloseTo(corner[1], 3);
    useProjectStore.getState().undo();
    expect(doc().building.floors).toHaveLength(before);
    expect(doc().building.floors[0].walls).toHaveLength(0);
  });

  it('furnishes rooms by their names, inside them', () => {
    const [id] = createStoreys([sheetOf(FLAT)], { ...options, furnish: true });
    const { items } = getFloor(doc(), id)!;
    const has = items.map((i) => i.source.kind === 'catalog' && i.source.catalogItemId);
    for (const wanted of ['bed.double', 'wardrobe', 'toilet', 'sink', 'sofa.3seat', 'coffee.table']) expect(has).toContain(wanted);
    for (const i of items) {
      expect(i.transform.position.x).toBeGreaterThan(0.1);
      expect(i.transform.position.x).toBeLessThan(8.9);
      expect(i.transform.position.z).toBeGreaterThan(0.1);
      expect(i.transform.position.z).toBeLessThan(6.9);
    }
  });
});

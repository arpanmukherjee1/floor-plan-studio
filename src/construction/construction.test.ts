import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '../lib/factory';
import { createShowHome } from '../sample/showHome';
import { applyEdits } from '../services/edit';
import { planServices } from '../services/generate';
import { rulesFor } from '../services/codes';
import { readHouse } from '../services/house';
import { servicesTools } from '../services/assistantTools';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { Project } from '../types/model';
import { buildDrawingSet, sheetList } from './buildSet';
import { fitScale, Labels, overlaps, SCALES } from './kit/paper';
import { drawingModel } from './model';
import { DEFAULTS } from './options';
import { quantities } from './quantities';
import { loadBearing, proposeStructure, spansOf } from './structure';

function box(name: string, w: number, d: number, height = 2.6): Project {
  const p = createEmptyProject(name);
  const f = p.building.floors[0];
  const wall = (id: string, a: number, b: number, c: number, e: number) => ({ id, start: { x: a, y: b }, end: { x: c, y: e }, thickness: 0.2, height });
  f.height = height;
  f.walls = [wall('n', 0, 0, w, 0), wall('e', w, 0, w, d), wall('s', w, d, 0, d), wall('w', 0, d, 0, 0)];
  f.openings = [{ id: 'door', kind: 'door', hostWallId: 's', offset: 1.5, width: 0.9, height: 2.05, sillHeight: 0 }];
  return p;
}
const rules = rulesFor('eu');

describe('structure', () => {
  it('puts footings under carrying walls, lintels over openings and beams across wide rooms', () => {
    const house = readHouse(createShowHome());
    const storey = house.ground!;
    const members = proposeStructure(house, storey, rules);
    expect(members.filter((m) => m.kind === 'stripFooting')).toHaveLength(loadBearing(storey).size);
    expect(members.filter((m) => m.label?.toLowerCase().includes('lintel'))).toHaveLength(storey.floor.openings.length);
    expect(members.filter((m) => m.label === 'Steel beam')).toHaveLength(1);
    expect(members.every((m) => m.auto)).toBe(true);
    expect(proposeStructure(house, storey, rules)).toEqual(members);
  });

  it('keeps beam ends off windows and doors', () => {
    const storey = readHouse(createShowHome()).ground!;
    for (const [a, b] of spansOf(storey, rules).flatMap((s) => s.beams))
      for (const e of [a, b])
        for (const o of storey.floor.openings) {
          const w = storey.floor.walls.find((x) => x.id === o.hostWallId)!;
          const t = o.offset / Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
          const c = { x: w.start.x + (w.end.x - w.start.x) * t, y: w.start.y + (w.end.y - w.start.y) * t };
          expect(Math.hypot(c.x - e.x, c.y - e.y)).toBeGreaterThan(o.width / 2);
        }
  });

  it('spans halls with trusses', () => {
    const house = readHouse(box('Hall', 40, 24, 7));
    expect(proposeStructure(house, house.ground!, rules).filter((m) => m.kind === 'truss').length).toBeGreaterThan(4);
  });
});

describe('paper', () => {
  it('picks the largest standard scale that fits', () => {
    const area = { x: 0, y: 0, w: 300, h: 200 };
    const s = fitScale({ w: 12, h: 8 }, area)!;
    expect(SCALES).toContain(s);
    expect((12 * 1000) / s).toBeLessThanOrEqual(300);
    expect((8 * 1000) / s).toBeLessThanOrEqual(200);
  });

  it('never lets two labels overlap', () => {
    const labels = new Labels();
    const placed = Array.from({ length: 30 }, () => labels.place({ x: 50, y: 50 }, 12, 4, [{ x: 0, y: 0 }]));
    const boxes = placed.filter((r) => r !== null);
    expect(boxes.length).toBe(30);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(overlaps(a, b, 0)).toBe(false)));
  });
});

describe('drawing set', () => {
  it('holds every kind of sheet for the show home, each number once', () => {
    const { doc, sheets } = buildDrawingSet(createShowHome(), DEFAULTS);
    expect(doc.getNumberOfPages()).toBe(sheets.length);
    const numbers = sheets.map((s) => s.number);
    expect(new Set(numbers).size).toBe(numbers.length);
    for (const n of ['A-001', 'A-002', 'A-110', 'A-201', 'A-301', 'A-400', 'A-501', 'A-521', 'A-600', 'A-701', 'S-100', 'S-210', 'E-110', 'E-210', 'E-300', 'E-310', 'P-110', 'P-210', 'P-300', 'M-110']) expect(numbers).toContain(n);
    expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(50_000);
  }, 30_000);

  it('leaves the project alone, draws only the chosen groups and survives an empty plot', () => {
    const p = box('Hut', 4, 3);
    const before = JSON.stringify(p);
    const { sheets } = buildDrawingSet(p, { ...DEFAULTS, groups: ['plans'] });
    expect(sheets.map((s) => s.number)).toEqual(['A-001', 'A-110', 'A-400']);
    expect(JSON.stringify(p)).toBe(before);
    expect(buildDrawingSet(createEmptyProject('Nothing'), DEFAULTS).sheets.length).toBeGreaterThan(0);
  }, 30_000);

  it('goes to bigger paper before the drawing gets unreadable, or splits it', () => {
    const plans = (scale: number | null) => sheetList(drawingModel(box('Hall', 60, 30, 8), 'P1'), { ...DEFAULTS, scale, groups: ['plans'] }).filter((s) => s.number.startsWith('A-11'));
    expect(plans(null).every((s) => s.scale! <= 100)).toBe(true);
    expect(plans(50).every((s) => s.scale === 50)).toBe(true);
    expect(plans(50).length).toBeGreaterThan(1);
  });

  it('measures plausible quantities', () => {
    const list = quantities(drawingModel(box('Hut', 4, 3), 'P1'));
    const slab = list.find((q) => q.item.startsWith('Ground slab'))!;
    expect(slab.amount).toBeCloseTo(4.2 * 3.2 * 0.15, 1);
    expect(list.every((q) => q.amount > 0 && Number.isFinite(q.amount))).toBe(true);
  });
});

describe('editing by hand', () => {
  const planned = (): Project => {
    const p = createShowHome();
    for (const [id, services] of planServices(p)) p.building.floors.find((f) => f.id === id)!.services = services;
    return p;
  };

  it('snaps to walls, joins a circuit, routes again and keeps the point when planning again', () => {
    const p = planned();
    const floor = p.building.floors[0];
    const { services, added } = applyEdits(p, floor.id, [{ do: 'add', kind: 'socket2', at: { x: 4.6, y: 0.5 } }]);
    const socket = services.points.find((q) => q.id === added[0])!;
    expect(socket.wallId).toBeTruthy();
    expect(socket.circuitId).toBeTruthy();
    expect(services.runs.some((r) => r.toId === socket.id)).toBe(true);
    floor.services = services;
    const again = planServices(p).get(floor.id)!;
    expect(again.points.find((q) => q.id === socket.id)?.position).toEqual(socket.position);

    const { services: moved } = applyEdits(p, floor.id, [{ do: 'move', id: socket.id, at: { x: 0.4, y: 6 } }, { do: 'delete', id: 'nobody' }]);
    expect(moved.points.find((q) => q.id === socket.id)!.position).not.toEqual(socket.position);
    expect(moved.points).toHaveLength(services.points.length);
  });
});

describe('tools for the assistant', () => {
  const run = (name: string, input: Record<string, unknown>) =>
    servicesTools.find((t) => t.name === name)!.run(input, { floorId: useProjectStore.getState().doc.building.floors[0].id, signal: new AbortController().signal }) as Record<string, unknown>;
  beforeEach(() => {
    useProjectStore.getState().loadProject(createShowHome());
    useViewStore.getState().setVisibleSystems([]);
  });

  it('stay within the size limits', () => {
    for (const t of servicesTools) {
      expect(t.description.length).toBeLessThanOrEqual(1024);
      expect(JSON.stringify(t.inputSchema).length).toBeLessThanOrEqual(4096);
    }
  });

  it('plan, edit and report', () => {
    const plan = run('plan_services', { code: 'in' });
    expect(plan.circuits).toBeGreaterThan(4);
    expect(useProjectStore.getState().settings.buildingCode).toBe('in');
    expect(useViewStore.getState().visibleSystems.length).toBeGreaterThan(5);
    const made = run('edit_services', { edits: [{ do: 'add', kind: 'socket2', x: 2, y: 0.4, label: 'Desk' }] }).points as { id: string; label: string }[];
    expect(made[0].label).toBe('Desk');
    const report = run('services_report', { systems: ['power'] }).pointList as { id: string; byHand?: boolean }[];
    expect(report.find((p) => p.id === made[0].id)?.byHand).toBe(true);
    expect(run('edit_services', { edits: [{ do: 'delete', id: made[0].id }] }).deleted).toBe(1);
    expect(JSON.stringify(run('services_report', {})).length).toBeLessThan(40_000);
  });

  it('say what is wrong', () => {
    expect(() => run('plan_services', { systems: ['plumbing'] })).toThrow(/systems must be/);
    expect(() => run('edit_services', { edits: [{ do: 'add', kind: 'banana', x: 0, y: 0 }] })).toThrow(/not a kind/);
    expect(() => run('edit_services', { edits: [{ do: 'move', id: 'x', x: 0, y: 0 }] })).toThrow(/services_report/);
    expect(() => run('services_report', { storey: 'attic' })).toThrow(/no such storey/);
  });
});

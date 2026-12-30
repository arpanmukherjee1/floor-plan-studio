import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '../lib/factory';
import { useProjectStore } from '../state/projectStore';
import { structuresTools } from './assistantTools';
import { addLayout } from './place';
import { buildTemplate, findTemplate, TEMPLATES } from './templates';

const store = useProjectStore.getState;
const floorId = () => store().doc.building.floors[0].id;
const tool = (name: string) => structuresTools.find((t) => t.name === name)!;
const run = (name: string, input: Record<string, unknown> = {}) => tool(name).run(input, { floorId: floorId(), signal: new AbortController().signal }) as Record<string, any>;
const structure = () => store().doc.building.floors[0].structure ?? [];

beforeEach(() => store().loadProject(createEmptyProject('t')));

describe('tool definitions', () => {
  it.each(structuresTools.map((t) => [t.name, t] as const))('%s fits the limits', (_, t) => {
    expect(new TextEncoder().encode(t.description).length).toBeLessThanOrEqual(1024);
    expect(JSON.stringify(t.inputSchema).length).toBeLessThanOrEqual(4096);
  });
});

describe('create_structure', () => {
  it('builds in one undo step', () => {
    store().beginHistoryGroup();
    const made = run('create_structure', { template: 'warehouse', parameters: { length: 48 } });
    store().endHistoryGroup();
    expect(made.parameters.length).toBe(48);
    expect(structure().length).toBeGreaterThan(50);
    store().undo();
    expect(store().doc.building.floors[0].walls).toHaveLength(0);
    expect(structure()).toHaveLength(0);
  });
  it('puts a second one beside the first and replaces when asked', () => {
    const a = run('create_structure', { template: 'football' });
    const b = run('create_structure', { template: 'tennis' });
    expect(b.at.x).toBeGreaterThan(a.at.x + 60);
    run('create_structure', { template: 'tennis', replace: true, x: 0, y: 0 });
    const lines = store().doc.site.markings!;
    expect(Math.max(...lines.flatMap((m) => m.points.map((p) => p.x)))).toBeLessThan(13);
  });
  it('explains mistakes', () => {
    expect(() => run('create_structure', { template: 'castle' })).toThrow(/Use one of/);
    expect(() => run('create_structure', { template: 'football', parameters: { floors: 3 } })).toThrow(/no parameter floors/);
  });
});

describe('edit_structure', () => {
  it('adds, moves and deletes by kind', () => {
    run('edit_structure', { operations: [{ op: 'add_columns', at: [[0, 0], [6, 0]], height: 5 }, { op: 'add_beams', lines: [[0, 0, 6, 0]], z: 5 }] });
    expect(structure().map((m) => m.kind)).toEqual(['column', 'column', 'beam']);
    run('edit_structure', { operations: [{ op: 'change', kind: 'column', dx: 1, height: 7 }] });
    expect(structure()[0]).toMatchObject({ from: { x: 1 }, to: { x: 1, y: 7 } });
    run('edit_structure', { operations: [{ op: 'delete', kind: 'column' }] });
    expect(structure()).toHaveLength(1);
  });
  it('paints courts and finds them by group', () => {
    run('edit_structure', { operations: [{ op: 'add_marking', court: 'tennis', at: [[100, 0]], turn: 90 }] });
    expect(run('list_structures').markings.tennis).toBeGreaterThan(5);
    const ys = store().doc.site.markings!.flatMap((m) => m.points.map((p) => p.y));
    expect(Math.max(...ys)).toBeCloseTo(11.885, 1);
    run('edit_structure', { operations: [{ op: 'change', group: 'tennis', color: '#ffcc00' }] });
    expect(store().doc.site.markings!.every((m) => m.color === '#ffcc00')).toBe(true);
  });
  it('says which operation failed', () => {
    expect(() => run('edit_structure', { operations: [{ op: 'add_columns', at: [[0, 0]] }, { op: 'delete', kind: 'truss' }] })).toThrow(/Operation 2: Nothing matches.*1 before/);
  });
});

it.each(TEMPLATES.map((t) => [t.id]))('%s can be added to a furnished project, turned', (id) => {
  const t = findTemplate(id)!;
  run('create_structure', { template: 'bungalow' });
  const before = store().doc.building.floors[0].walls.length;
  const { at } = addLayout(buildTemplate(t), t.name, { turnDeg: 90 });
  expect(at.x).toBeGreaterThan(5);
  expect(store().doc.building.floors[0].walls.length).toBeGreaterThanOrEqual(before);
});

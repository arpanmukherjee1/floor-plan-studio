import { readdirSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyProject } from '../../lib/factory';
import { useProjectStore } from '../../state/projectStore';
import { useSelectionStore } from '../../state/selectionStore';
import { useViewStore } from '../../state/viewStore';
import type { HistoryStep } from '../../state/historyStep';
import { runTool, TOOLS } from '.';
import { TEXTURE_SETS } from './textures';

const { signal } = new AbortController();
const ps = () => useProjectStore.getState();
const floor = () => ps().doc.building.floors[0];

async function run(name: string, input: object, step: HistoryStep = {}) {
  const out = await runTool(name, input, step, signal);
  if (!out.ok) throw new Error(out.text);
  return JSON.parse(out.text.startsWith('{') || out.text.startsWith('[') ? out.text : JSON.stringify(out.text));
}

const FLAT = {
  rooms: [
    { name: 'Hall', corners: [[0, 3], [8, 3], [8, 4.5], [0, 4.5]] },
    { name: 'Living room', corners: [[0, 0], [5, 0], [5, 3], [0, 3]] },
    { name: 'Bedroom', corners: [[5, 0], [8, 0], [8, 3], [5, 3]] },
  ],
  openings: [{ kind: 'door', at: [2, 3] }, { kind: 'door', at: [6, 3.1] }, { kind: 'window', at: [2, 0], width: 1.8 }],
};

beforeEach(() => {
  const p = createEmptyProject('T');
  ps().loadProject(p);
  ps().setBootstrapped(true);
  useViewStore.getState().init(p);
  useSelectionStore.getState().clearSelection();
});

describe('assistant tools', () => {
  it('are described within the limits of Claude and the connector', () => {
    expect(new Set(TOOLS.map((t) => t.name)).size).toBe(TOOLS.length);
    for (const t of TOOLS) {
      expect(t.name).toMatch(/^[a-z][a-z0-9_]{2,63}$/);
      expect(t.description.length, t.name).toBeLessThan(1024);
      expect(t.inputSchema.type).toBe('object');
      expect(JSON.stringify(t.inputSchema).length, t.name).toBeLessThan(6000);
    }
  });

  it('know every texture', () => expect([...TEXTURE_SETS]).toEqual(readdirSync('public/assets/textures').sort()));

  it('build a flat from room outlines, sharing walls', async () => {
    const out = await run('edit_walls', FLAT);
    expect(out.rooms.map((r: { name: string }) => r.name).sort()).toEqual(['Bedroom', 'Hall', 'Living room']);
    expect(out.notes).toBeUndefined();
    expect(floor().walls).toHaveLength(9); // hall 4, living room 3, bedroom 2: the wall they share with the hall and each other is built once
    expect(floor().openings).toHaveLength(3);
    const outer = floor().walls.filter((w) => w.thickness === 0.25);
    expect(outer.length).toBeGreaterThanOrEqual(5);
  });

  it('make one undo step of a whole request, apart from what the person does meanwhile', async () => {
    const step: HistoryStep = {};
    await run('edit_walls', FLAT, step);
    await run('edit_rooms', { changes: [{ room: 'living room', style: 'japandi' }, { room: 'Hall', walls: '#8fa08a' }] }, step);
    await run('place_items', { add: [{ item: 'sofa.3seat', at: [2.5, 0.65] }] }, step);
    expect(ps().past).toHaveLength(1);
    ps().undo();
    expect(floor().walls).toHaveLength(0);
    ps().redo();
    ps().addWall(floor().id, { start: { x: 0, y: 9 }, end: { x: 1, y: 9 } });
    const before = ps().past.length;
    await run('place_items', { add: [{ item: 'plant', at: [1, 4] }] }, step);
    expect(ps().past).toHaveLength(before + 1);
    ps().undo();
    expect(floor().walls.some((w) => w.start.y === 9)).toBe(true);
  });

  it('place, turn and dress furniture, and report what is in the way', async () => {
    await run('edit_walls', FLAT);
    const out = await run('place_items', {
      add: [
        { item: 'sofa.3seat', at: [2.5, 0.65], sizes: { width: 9 }, materials: { body: 'Emerald Velvet' } },
        { item: 'armchair', at: [2.5, 0.7] },
        { item: 'dining.chair', at: [6, 1], facing: [7, 1] },
        { item: 'wardrobe', at: [2, 3.4] },
      ],
    });
    const [sofa, , chair] = floor().items;
    expect(sofa.params?.width).toBe(2.8);
    expect(sofa.materialOverrides?.body).toBe('mat.fabric.velvet');
    // front is local +z, turned by rotationY on the plan: (-sin, cos)
    expect([-Math.sin(chair.transform.rotationY), Math.cos(chair.transform.rotationY)].map((n) => Math.round(n))).toEqual([1, 0]);
    expect(out.problems.some((p: string) => p.includes('stands in'))).toBe(true);
    expect(out.problems.some((p: string) => p.includes('blocks the door'))).toBe(true);
    const id = sofa.id.slice(0, 8);
    await run('place_items', { change: [{ id, at: [2.5, 1.5], turn: 180, replaceWith: 'sofa.2seat' }] });
    expect(floor().items[0]).toMatchObject({ source: { catalogItemId: 'sofa.2seat' }, transform: { position: { x: 2.5, z: 1.5 } } });
    await run('place_items', { remove: [id] });
    expect(floor().items).toHaveLength(3);
  });

  it('push a wall and take its neighbours along', async () => {
    await run('edit_walls', FLAT);
    const divider = floor().walls.find((w) => w.start.x === 5 && w.end.x === 5)!;
    const out = await run('edit_walls', { push: [{ wall: divider.id.slice(0, 8), by: [-1, 0] }] });
    expect(out.rooms.find((r: { name: string }) => r.name === 'Living room').area).toBeCloseTo(12, 1);
  });

  it('build and edit own objects and materials', async () => {
    const steel = await run('make_material', { name: 'Red steel', color: '#aa2222', metalness: 0.6, roughness: 0.4 });
    const parts = [
      { name: 'Top', shape: 'cylinder', size: [0.5, 0.03, 0.5], at: [0, 0.5, 0], material: 'mat.wood.oakveneer' },
      { name: 'Leg', shape: 'cylinder', size: [0.03, 0.49, 0.03], at: [0.18, 0.245, 0], rotate: [0, 0, 5], material: steel.id, repeat: { count: 3, turn: 120 } },
    ];
    const made = await run('make_object', { name: 'Side stool', parts });
    expect(made.parts).toEqual(['Top', 'Leg']);
    const object = () => ps().doc.customObjects[0];
    expect(object().parts).toHaveLength(4);
    const top = object().parts.find((p) => p.name === 'Top')!.id;
    await run('make_object', { name: 'Side stool', change: 'side stool', parts: [{ ...parts[0], size: [0.6, 0.03, 0.6] }], removeParts: ['Leg 3'] });
    expect(object().parts).toHaveLength(3);
    expect(object().parts.find((p) => p.name === 'Top')).toMatchObject({ id: top, size: { x: 0.6 } });
    await run('place_items', { add: [{ item: 'Side stool', at: [1, 1] }] });
    expect(floor().items).toHaveLength(1);
  });

  it('lay out the grounds', async () => {
    await run('edit_walls', FLAT);
    const out = await run('edit_outdoors', {
      roof: { kind: 'gable', pitchDeg: 35 }, timeOfDay: 18.5, areas: [{ kind: 'pool', corners: [[0, 8], [6, 8], [6, 11], [0, 11]], height: 1.5 }], fences: [{ style: 'hedge', points: [[-3, -3], [12, -3]] }],
    });
    expect(out).toMatchObject({ roof: 'gable', areas: [{ kind: 'pool' }], fences: [{ style: 'hedge' }] });
    expect(ps().doc.site.timeOfDay).toBe(18.5);
  });

  it('say what to do instead when something is wrong', async () => {
    const fail = async (name: string, input: unknown) => {
      const past = ps().past.length;
      const out = await runTool(name, input, {}, signal);
      expect(out.ok).toBe(false);
      expect(ps().past.length).toBe(past);
      return out.text;
    };
    expect(await fail('place_items', { add: [{ item: 'sofa.enormous', at: [0, 0] }] })).toContain('sofa.3seat');
    expect(await fail('place_items', { add: [{ item: 'plant', at: 'here' }] })).toContain('add.0.at');
    expect(await fail('edit_rooms', { changes: [{ room: 'Attic' }] })).toContain('edit_walls');
    expect(await fail('make_material', { name: 'x', color: 'red' })).toContain('#a1b2c3');
    expect(await fail('nothing', {})).toContain('no tool');
    expect(await fail('read_project', '{"broken')).toContain('INVALID_JSON');
  });

  it('describe the project briefly', async () => {
    await run('edit_walls', FLAT);
    await run('place_items', { add: [{ item: 'bed.double', at: [6.5, 1.3] }] });
    useSelectionStore.getState().select([{ type: 'item', id: floor().items[0].id }]);
    const p = await run('read_project', {});
    expect(p.items[0]).toMatchObject({ item: 'bed.double', room: 'Bedroom', turn: 0 });
    expect(p.selected[0]).toContain('bed.double');
    expect((await run('find_catalog', { kind: 'items', words: 'sofas' })).length).toBeGreaterThan(4);
  });
});

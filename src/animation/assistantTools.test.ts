import { beforeEach, describe, expect, it } from 'vitest';
import { createShowHome } from '../sample/showHome';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { CustomPart } from '../types/model';
import { animationTools } from './assistantTools';
import { useFilmStore, nextStatus } from './films/filmStore';

const part = (id: string, name: string, group?: string): CustomPart => ({
  id, name, group, shape: 'box', size: { x: 1, y: 0.1, z: 0.2 }, position: { x: 0.5, y: 1, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  bevel: 0, subdivision: 0, taper: 0, twist: 0, bend: 0, materialId: 'm',
} as CustomPart);
const state = () => useProjectStore.getState();
const run = (name: string, input: Record<string, unknown>) =>
  animationTools.find((t) => t.name === name)!.run(input, { floorId: state().doc.building.floors[0].id, signal: new AbortController().signal }) as Record<string, never>;
const animation = () => state().doc.customObjects[0].animation!;

beforeEach(() => {
  state().loadProject(createShowHome());
  state().upsertCustomObject({ id: 'fan', name: 'Fan', parts: [part('hub', 'Hub'), part('b1', 'Blade', 'Blades'), part('b2', 'Blade 2', 'Blades')] });
});

describe('tools', () => {
  it('keep to the size limits', () => {
    for (const t of animationTools) {
      expect(new TextEncoder().encode(t.description).length, t.name).toBeLessThanOrEqual(1024);
      expect(JSON.stringify(t.inputSchema).length, t.name).toBeLessThanOrEqual(4096);
    }
  });
});

describe('animate_object', () => {
  it('uses presets and names', () => {
    expect(run('animate_object', { object: 'fan', preset: 'fan', target: 'blades', duration: 2 })).toMatchObject({ duration: 2, trigger: 'always', movements: ['Blades: turn y, 2 keys'] });
    expect(animation().tracks[0]).toMatchObject({ target: { kind: 'group', name: 'Blades' }, keys: [{ t: 0, v: 0 }, { t: 2 }] });
  });
  it('takes keyframes in degrees, and replaces the same movement', () => {
    const tracks = [{ target: 'Hub', channel: 'turn', axis: 'z', keys: [[0, 0], [1.5, 180]], pivot: [0, 1, 0] }];
    run('animate_object', { object: 'Fan', tracks, repeat: 'once', trigger: 'click' });
    run('animate_object', { object: 'Fan', tracks });
    expect(animation()).toMatchObject({ duration: 1.5, repeat: 'once', trigger: 'click' });
    expect(animation().tracks).toHaveLength(1);
    expect(animation().tracks[0].keys[1].v).toBeCloseTo(Math.PI);
    run('animate_object', { object: 'Fan', tracks: [], replace: true });
    expect(state().doc.customObjects[0].animation).toBeUndefined();
  });
  it('explains mistakes', () => {
    expect(() => run('animate_object', { object: 'Gate', preset: 'spin' })).toThrow(/There are: "Fan"/);
    expect(() => run('animate_object', { object: 'Fan', preset: 'spin', target: 'Motor' })).toThrow(/Blades/);
    expect(() => run('animate_object', { object: 'Fan', tracks: [{ target: 'Hub', channel: 'move', axis: 'x', keys: [[1, 0], [0, 1]] }] })).toThrow(/go up/);
    expect(() => run('animate_object', { object: 'Fan', tracks: [{ target: 'Hub', channel: 'move', axis: 'x', keys: [[0, 0], [1, NaN]] }] })).toThrow(/number/);
    expect(() => run('animate_object', { object: 'Fan' })).toThrow(/Nothing to change/);
  });
});

describe('make_film', () => {
  const film = () => state().doc.films.at(-1)!;
  it('makes shots of subjects', () => {
    const out = run('make_film', {
      name: 'Tour',
      shots: [
        { subject: 'overall', move: 'approach', time: [8, 12], caption: 'Hello' },
        { subject: 'entrance' },
        { subject: 'Study', move: 'walk', from: 'Bedroom' },
        { subject: 'bedroom', duration: 5 },
        { subject: 'Ground Floor' },
        { camera: [{ position: [20, 3, 20], target: [6, 1, 4] }], build: [0, 1] },
      ],
    });
    expect(out.shots).toHaveLength(6);
    expect(film().name).toBe('Tour');
    expect(film().shots[0].timeOfDay).toEqual([8, 12]);
    expect(film().shots[2].camera.length).toBeGreaterThan(3); // through the doors
    expect(film().shots[5].build).toEqual([0, 1]);
    for (const s of film().shots) for (const c of s.camera) expect([...c.position, ...c.target].every(Number.isFinite)).toBe(true);
  });
  it('makes ready-made ones and says what is missing', () => {
    expect(run('make_film', { ready_made: 'building', name: 'Our house' }).name).toBe('Our house');
    expect(run('make_film', { ready_made: 'services' }).name).toBeTruthy();
    state().setServices(state().doc.building.floors[0].id, undefined);
    expect(() => run('make_film', { ready_made: 'services' })).toThrow(/wiring/);
    expect(() => run('make_film', { shots: [{ subject: 'Ballroom' }] })).toThrow(/Bathroom/);
    expect(() => run('make_film', { shots: [{ subject: 'overall', systems: ['gas'] }] })).toThrow(/no gas/);
    expect(() => run('make_film', {})).toThrow(/shots/);
  });
});

describe('play_film', () => {
  it('opens the 3D view and gives back what was there', () => {
    expect(() => run('play_film', {})).toThrow(/make_film/);
    run('make_film', { ready_made: 'flythrough' });
    expect(run('play_film', { film: 'fly-through' })).toMatchObject({ playing: 'Fly-through' });
    expect(useFilmStore.getState().status).toBe('preparing');
    expect(useViewStore.getState()).toMatchObject({ mode: 'walkthrough', threeD: { showRoof: true, editing: false } });
    useViewStore.getState().setMode('design');
    expect(useFilmStore.getState().status).toBe('idle');
    expect(useViewStore.getState().threeD).toMatchObject({ showRoof: false, editing: true });
  });

  it('saves instead of playing when asked for the video', () => {
    run('make_film', { ready_made: 'flythrough' });
    expect(run('play_film', { save: true })).toMatchObject({ saving: 'Fly-through', tell_the_person: expect.stringContaining('downloads') });
    expect(nextStatus()).toBe('saving');
    run('play_film', {});
    expect(nextStatus()).toBe('playing');
    useViewStore.getState().setMode('design');
  });
});

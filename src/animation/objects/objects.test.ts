import { describe, expect, it } from 'vitest';
import { Matrix4, Vector3 } from 'three';
import type { AnimationTrack, CustomObject, CustomPart } from '../../types/model';
import { addMovement, MOVEMENTS, withDuration } from './presets';
import { buildRig, partMotion } from './pose';
import { pruned, shifted, targetFor, withGroupName, withPartIds } from './targets';
import { advance, ease, sampleTrack, trackTime } from './timing';

const part = (id: string, x: number, more: Partial<CustomPart> = {}): CustomPart => ({
  id, name: id, shape: 'box', size: { x: 1, y: 2, z: 0.1 }, position: { x, y: 1, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
  bevel: 0, subdivision: 0, taper: 0, twist: 0, bend: 0, materialId: 'm', ...more,
} as CustomPart);
const track = (t: Partial<AnimationTrack>): AnimationTrack => ({ id: 't', target: { kind: 'object' }, channel: 'move', axis: 'x', keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }], easing: 'linear', ...t });
const object = (parts: CustomPart[]): CustomObject => ({ id: 'o', name: 'O', parts });

describe('timing', () => {
  it('reads keys with easing and holds the ends', () => {
    const t = track({ keys: [{ t: 1, v: 2 }, { t: 3, v: 4 }] });
    expect([0, 1, 2, 3, 9].map((x) => sampleTrack(t, x))).toEqual([2, 2, 3, 4, 4]);
    expect(sampleTrack({ ...t, easing: 'step' }, 2.9)).toBe(2);
    expect(sampleTrack({ ...t, keys: [], channel: 'size' }, 1)).toBe(1);
    for (const k of ['linear', 'smooth', 'bounce', 'step'] as const) expect([ease(k, 0), ease(k, 1)]).toEqual([0, 1]);
  });
  it('repeats', () => {
    expect(trackTime({ duration: 2, repeat: 'loop' }, 5)).toBe(1);
    expect(trackTime({ duration: 2, repeat: 'pingpong' }, 3)).toBe(1);
    expect(trackTime({ duration: 2, repeat: 'once' }, 5)).toBe(2);
  });
  it('opens and closes a once movement, and lets a loop finish its round', () => {
    const once = { duration: 1, repeat: 'once' } as const;
    expect(advance(once, 0.9, 0.5, true)).toBe(1);
    expect(advance(once, 0.3, 0.5, false)).toBe(0);
    const loop = { duration: 2, repeat: 'loop' } as const;
    expect(advance(loop, 1.5, 0.25, false)).toBe(1.75);
    expect(advance(loop, 1.75, 0.5, false)).toBe(0);
    expect(advance(loop, 0, 0.5, false)).toBe(0);
  });
});

describe('pose', () => {
  const where = (parts: CustomPart[], tracks: AnimationTrack[], id: string, t: number, p: [number, number, number]) => {
    const { chains } = buildRig(parts, { duration: 1, repeat: 'once', trigger: 'always', tracks });
    return new Vector3(...p).applyMatrix4(partMotion(chains.get(id)!, t, new Matrix4())).toArray().map((v) => +v.toFixed(4) + 0);
  };
  it('turns about the given hinge', () => {
    const swing = track({ target: { kind: 'part', id: 'a' }, channel: 'turn', axis: 'y', keys: [{ t: 0, v: 0 }, { t: 1, v: Math.PI / 2 }], pivot: { x: -0.5, y: 0, z: 0 } });
    expect(where([part('a', 0)], [swing], 'a', 1, [-0.5, 1, 0])).toEqual([-0.5, 1, 0]);
    expect(where([part('a', 0)], [swing], 'a', 1, [0.5, 1, 0])).toEqual([-0.5, 1, -1]);
  });
  it('carries a part along with its group and the object', () => {
    const parts = [part('a', -1, { group: 'g' }), part('b', 1, { group: 'g' })];
    const tracks = [
      track({ id: '1' }),
      track({ id: '2', target: { kind: 'group', name: 'g' }, channel: 'turn', axis: 'y', keys: [{ t: 0, v: 0 }, { t: 1, v: Math.PI }] }),
      track({ id: '3', target: { kind: 'part', id: 'a' }, axis: 'y' }),
    ];
    // up 1, half a turn about the middle of the group, then 1 along x
    expect(where(parts, tracks, 'a', 1, [-1, 1, 0])).toEqual([2, 2, 0]);
    expect(where(parts, tracks, 'b', 1, [1, 1, 0])).toEqual([0, 1, 0]);
  });
  it('sizes around the centre of the target', () => {
    const grow = track({ channel: 'size', keys: [{ t: 0, v: 1 }, { t: 1, v: 2 }] });
    expect(where([part('a', 3)], [grow], 'a', 1, [3.5, 0, 0])).toEqual([4, 0, 0]);
  });
});

describe('presets', () => {
  const o = object([part('a', 0, { group: 'g' }), part('b', 1.5, { group: 'g' })]);
  it('all give ascending keys inside the length', () => {
    for (const { id } of MOVEMENTS) {
      const a = addMovement(o, id, { kind: 'group', name: 'g' });
      for (const { keys } of a.tracks) {
        expect(keys[0].t).toBe(0);
        expect(keys[keys.length - 1].t).toBeCloseTo(a.duration);
        keys.slice(1).forEach((k, i) => expect(k.t).toBeGreaterThan(keys[i].t));
      }
    }
  });
  it('puts a conveyor one part further', () => {
    expect(addMovement(o, 'conveyor', { kind: 'group', name: 'g' }).tracks[0].keys[1].v).toBeCloseTo(1.5);
  });
  it('fits a second movement into the length of the first', () => {
    const first = { ...o, animation: addMovement(o, 'spin', { kind: 'object' }) };
    const both = addMovement(first, 'bob', { kind: 'part', id: 'a' });
    expect(both.duration).toBe(6);
    expect(both.tracks).toHaveLength(2);
    expect(both.tracks[1].keys.map((k) => k.t)).toEqual([0, 1.5, 3, 4.5, 6]);
    const open = addMovement(first, 'slide', { kind: 'part', id: 'a' }).tracks[1].keys;
    expect(open[0].v).toBe(open[open.length - 1].v);
    const again = addMovement({ ...o, animation: both }, 'fan', { kind: 'object' });
    expect(again.tracks).toHaveLength(2); // replaced the spin
    expect(again.tracks[1].keys.at(-1)!.v).toBeCloseTo(5 * 2 * Math.PI);
  });
  it('stretches', () => {
    expect(withDuration(addMovement(o, 'bob', { kind: 'object' }), 6).tracks[0].keys.map((k) => k.t)).toEqual([0, 3, 6]);
  });
});

describe('targets', () => {
  const o = object([part('a', 0, { group: 'g' }), part('b', 1.5, { group: 'g' }), part('c', 3)]);
  it('picks what a selection means', () => {
    expect(targetFor(['a', 'b'], o.parts)).toEqual({ kind: 'group', name: 'g' });
    expect(targetFor(['a', 'c'], o.parts)).toBeNull();
    expect(targetFor(['c'], o.parts)).toEqual({ kind: 'part', id: 'c' });
  });
  it('stays attached through copies, renames, moves and deletions', () => {
    const animation = addMovement(o, 'swing', { kind: 'part', id: 'c' });
    expect(withPartIds(animation, new Map([['c', 'z']]))!.tracks[0].target).toEqual({ kind: 'part', id: 'z' });
    const grouped = addMovement(o, 'spin', { kind: 'group', name: 'g' });
    expect(withGroupName(grouped, 'g', 'h')!.tracks[0].target).toEqual({ kind: 'group', name: 'h' });
    expect(shifted(animation, { x: 1, y: 0, z: 0 })!.tracks[0].pivot!.x).toBeCloseTo(3.5);
    expect(pruned({ ...o, parts: o.parts.slice(0, 2), animation }).animation).toBeUndefined();
    expect(pruned({ ...o, animation }).animation).toBe(animation);
  });
});

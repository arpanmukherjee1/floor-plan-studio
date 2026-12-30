import { newId } from '../../lib/id';
import { partsExtents } from '../../objects/bounds';
import type { AnimationTrack, CustomObject, Easing, ObjectAnimation, Vec3 } from '../../types/model';
import { partsOf, sameTarget, type Target } from './targets';

/** Ready-made movements, sized to the thing they move. Plain data: they end up as ordinary tracks. */

export type PresetId = 'spin' | 'fan' | 'swing' | 'slide' | 'gate' | 'bob' | 'breathe' | 'sway' | 'conveyor';

export const MOVEMENTS: { id: PresetId; label: string; hint: string }[] = [
  { id: 'spin', label: 'Spin', hint: 'Turns slowly on the spot' },
  { id: 'fan', label: 'Ceiling fan', hint: 'Turns fast, all the time' },
  { id: 'swing', label: 'Swing open', hint: 'Opens like a door when clicked' },
  { id: 'slide', label: 'Slide', hint: 'Slides out when clicked, like a drawer' },
  { id: 'gate', label: 'Sliding gate', hint: 'Slides aside as you come near' },
  { id: 'bob', label: 'Bob', hint: 'Floats up and down' },
  { id: 'breathe', label: 'Breathe', hint: 'Swells and shrinks a little' },
  { id: 'sway', label: 'Sway', hint: 'Leans from side to side, like a branch' },
  { id: 'conveyor', label: 'Conveyor', hint: 'Moves along and starts again' },
];

type Draft = Pick<AnimationTrack, 'channel' | 'axis' | 'keys' | 'easing' | 'pivot'>;
interface Movement extends Omit<ObjectAnimation, 'tracks'> {
  drafts: Draft[];
}

const TURN = Math.PI * 2;
const keys = (...pairs: [number, number][]) => pairs.map(([t, v]) => ({ t, v }));

/** Distance after which a row of equal parts looks the same again, along x. */
function spacing(xs: number[], width: number): number {
  const sorted = [...new Set(xs.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((x, i) => x - sorted[i]);
  return gaps.length ? Math.min(...gaps) : Math.max(0.1, width);
}

function movement(id: PresetId, target: Target, object: CustomObject): Movement {
  const parts = partsOf(target, object.parts);
  const { min, max } = partsExtents(parts);
  const [w, h, d] = [0, 1, 2].map((i) => max[i] - min[i]);
  const mid: Vec3 = { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 };
  const one = (channel: Draft['channel'], axis: Draft['axis'], k: Draft['keys'], easing: Easing, pivot?: Vec3): Draft[] => [{ channel, axis, keys: k, easing, ...(pivot && { pivot }) }];
  switch (id) {
    case 'spin':
      return { duration: 6, repeat: 'loop', trigger: 'always', drafts: one('turn', 'y', keys([0, 0], [6, TURN]), 'linear') };
    case 'fan':
      return { duration: 1.2, repeat: 'loop', trigger: 'always', drafts: one('turn', 'y', keys([0, 0], [1.2, TURN]), 'linear') };
    case 'swing':
      return { duration: 1.2, repeat: 'once', trigger: 'click', drafts: one('turn', 'y', keys([0, 0], [1.2, -(100 * Math.PI) / 180]), 'smooth', { x: min[0], y: mid.y, z: mid.z }) };
    case 'slide':
      return { duration: 1, repeat: 'once', trigger: 'click', drafts: one('move', 'z', keys([0, 0], [1, Math.max(0.05, d * 0.8)]), 'smooth') };
    case 'gate':
      return { duration: 3, repeat: 'once', trigger: 'near', drafts: one('move', 'x', keys([0, 0], [3, w * 0.95]), 'smooth') };
    case 'bob': {
      const up = Math.min(0.2, Math.max(0.02, h * 0.15));
      return { duration: 3, repeat: 'loop', trigger: 'always', drafts: one('move', 'y', keys([0, 0], [1.5, up], [3, 0]), 'smooth') };
    }
    case 'breathe':
      return {
        duration: 4, repeat: 'loop', trigger: 'always',
        drafts: (['x', 'y', 'z'] as const).flatMap((axis) => one('size', axis, keys([0, 1], [2, 1.05], [4, 1]), 'smooth', { ...mid, y: min[1] })),
      };
    case 'sway':
      return { duration: 4, repeat: 'loop', trigger: 'always', drafts: one('turn', 'z', keys([0, 0], [1, 0.07], [3, -0.07], [4, 0]), 'smooth', { ...mid, y: min[1] }) };
    case 'conveyor':
      return { duration: 2, repeat: 'loop', trigger: 'always', drafts: one('move', 'x', keys([0, 0], [2, spacing(parts.map((p) => p.position.x), w)]), 'linear') };
  }
}

/** Fit a movement into an object that already moves: length and repeat belong to the whole object. */
function fit(m: Movement, to: Pick<ObjectAnimation, 'duration' | 'repeat'>): Draft[] {
  const cycles = m.repeat === 'once' ? 1 : Math.max(1, Math.round(to.duration / m.duration));
  const scale = to.duration / (m.duration * cycles);
  return m.drafts.map((draft) => {
    let k = draft.keys;
    if (m.repeat === 'once' && to.repeat === 'loop') {
      // out and back, or it would jump at the end of each round
      k = [...k.map((x) => ({ t: x.t / 2, v: x.v })), ...[...k].reverse().slice(1).map((x) => ({ t: m.duration - x.t / 2, v: x.v }))];
    }
    const span = k[k.length - 1].v - k[0].v;
    const turns = draft.channel === 'turn' && Math.abs(span - TURN) < 1e-9; // whole turns go on, they don't restart
    const tiled = Array.from({ length: cycles }, (_, c) =>
      (c && (turns || span === 0) ? k.slice(1) : k).map((x) => ({ t: (x.t + c * m.duration) * scale, v: x.v + (turns ? c * TURN : 0) })),
    ).flat();
    return { ...draft, keys: tiled };
  });
}

/** Add a movement, taking the place of the one the target had on the same channels. */
export function addMovement(object: CustomObject, id: PresetId, target: Target): ObjectAnimation {
  const m = movement(id, target, object);
  const now = object.animation;
  const replaced = (t: AnimationTrack) => sameTarget(t.target, target) && m.drafts.some((d) => d.channel === t.channel && d.axis === t.axis);
  const others = now?.tracks.filter((t) => !replaced(t)) ?? [];
  const alone = !others.length;
  const { duration, repeat, trigger } = alone ? m : now!;
  const drafts = alone ? m.drafts : fit(m, now!);
  return { duration, repeat, trigger, tracks: [...others, ...drafts.map((d) => ({ ...d, id: newId(), target }))] };
}

/** Change the length; every key keeps its share of it. */
export function withDuration(a: ObjectAnimation, duration: number): ObjectAnimation {
  const k = duration / a.duration;
  return { ...a, duration, tracks: a.tracks.map((t) => ({ ...t, keys: t.keys.map((x) => ({ t: x.t * k, v: x.v })) })) };
}

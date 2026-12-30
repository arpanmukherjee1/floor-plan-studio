import type { AnimationTrack, Easing, ObjectAnimation } from '../../types/model';

/** When things move: easing, reading keys, and the playhead with its triggers. Pure maths, no three.js. */

const bounceOut = (u: number): number => {
  const n = 7.5625;
  const d = 2.75;
  if (u < 1 / d) return n * u * u;
  if (u < 2 / d) return n * (u - 1.5 / d) ** 2 + 0.75;
  if (u < 2.5 / d) return n * (u - 2.25 / d) ** 2 + 0.9375;
  return n * (u - 2.625 / d) ** 2 + 0.984375;
};

export function ease(kind: Easing, u: number): number {
  const x = Math.min(1, Math.max(0, u));
  if (kind === 'smooth') return x * x * (3 - 2 * x);
  if (kind === 'bounce') return bounceOut(x);
  if (kind === 'step') return x < 1 ? 0 : 1;
  return x;
}

/** Value of a track that moves nothing. */
export const restValue = (channel: AnimationTrack['channel']): number => (channel === 'size' ? 1 : 0);

export function sampleTrack({ keys, easing, channel }: Pick<AnimationTrack, 'keys' | 'easing' | 'channel'>, t: number): number {
  if (!keys.length) return restValue(channel);
  if (t <= keys[0].t) return keys[0].v;
  const next = keys.findIndex((k) => k.t > t);
  if (next < 0) return keys[keys.length - 1].v;
  const [a, b] = [keys[next - 1], keys[next]];
  return a.v + (b.v - a.v) * ease(easing, (t - a.t) / (b.t - a.t));
}

/** After this long the movement is back where it began (or, for `once`, done). */
export const period = ({ duration, repeat }: Pick<ObjectAnimation, 'duration' | 'repeat'>): number => (repeat === 'pingpong' ? 2 : 1) * duration;

/** Time on the tracks for a playhead that has run for `head` seconds. */
export function trackTime({ duration, repeat }: Pick<ObjectAnimation, 'duration' | 'repeat'>, head: number): number {
  if (repeat === 'once') return Math.min(duration, Math.max(0, head));
  if (repeat === 'loop') return head % duration;
  const t = head % (2 * duration);
  return t > duration ? 2 * duration - t : t;
}

/**
 * Move a playhead on. `on` is what the trigger asks for. A `once` movement runs to its end while on and back
 * again when off (a gate, a drawer); repeating ones finish the round they are in before they stop.
 */
export function advance(anim: Pick<ObjectAnimation, 'duration' | 'repeat'>, head: number, dt: number, on: boolean): number {
  if (anim.repeat === 'once') return Math.min(anim.duration, Math.max(0, head + (on ? dt : -dt)));
  const p = period(anim);
  if (on) return (head + dt) % p;
  return head === 0 || head + dt >= p ? 0 : head + dt;
}

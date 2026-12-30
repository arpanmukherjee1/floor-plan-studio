import { Matrix4, Vector3 } from 'three';
import type { AnimationTrack, CustomPart, Id, ObjectAnimation } from '../../types/model';
import { sampleTrack } from './timing';
import { centreOf, partsOf, targetKey } from './targets';

/** Where the parts of an object are at a moment: the object moves its groups, a group moves its parts. */

interface Actor {
  pivot: Vector3; // for tracks without their own
  tracks: AnimationTrack[];
}

export interface Rig {
  /** part id -> what moves it, outermost first */
  chains: Map<Id, Actor[]>;
}

export function buildRig(parts: CustomPart[], { tracks }: ObjectAnimation): Rig {
  const actors = new Map<string, Actor>();
  for (const t of tracks) {
    const key = targetKey(t.target);
    let actor = actors.get(key);
    if (!actor) {
      const c = centreOf(partsOf(t.target, parts));
      actors.set(key, (actor = { pivot: new Vector3(c.x, c.y, c.z), tracks: [] }));
    }
    actor.tracks.push(t);
  }
  const chains = new Map<Id, Actor[]>();
  for (const p of parts) {
    const chain = ['object', `group ${p.group}`, `part ${p.id}`].flatMap((k) => actors.get(k) ?? []);
    if (chain.length) chains.set(p.id, chain);
  }
  return { chains };
}

const AXIS = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const m = new Matrix4();
const around = new Matrix4();
const pivot = new Vector3();

/** out = out x (`inner` done around a point) */
function applyAround(out: Matrix4, inner: Matrix4, p: Vector3): void {
  out.multiply(around.makeTranslation(p.x, p.y, p.z)).multiply(inner).multiply(around.makeTranslation(-p.x, -p.y, -p.z));
}

function applyActor(out: Matrix4, actor: Actor, t: number): void {
  // sized first, then turned, then moved: so in matrices the other way round
  for (const channel of ['move', 'turn', 'size'] as const)
    for (const track of actor.tracks) {
      if (track.channel !== channel) continue;
      const v = sampleTrack(track, t);
      const { axis } = track;
      if (channel === 'move') {
        out.multiply(m.makeTranslation(axis === 'x' ? v : 0, axis === 'y' ? v : 0, axis === 'z' ? v : 0));
        continue;
      }
      if (track.pivot) pivot.set(track.pivot.x, track.pivot.y, track.pivot.z);
      else pivot.copy(actor.pivot);
      if (channel === 'turn') m.makeRotationAxis(AXIS[axis], v);
      else {
        const s = Math.max(1e-4, v); // zero would leave no surface to light
        m.makeScale(axis === 'x' ? s : 1, axis === 'y' ? s : 1, axis === 'z' ? s : 1);
      }
      applyAround(out, m, pivot);
    }
}

/** Object-space movement of a part at track time `t`, to put in front of its own placement. */
export function partMotion(chain: Actor[], t: number, out: Matrix4): Matrix4 {
  out.identity();
  for (const actor of chain) applyActor(out, actor, t);
  return out;
}

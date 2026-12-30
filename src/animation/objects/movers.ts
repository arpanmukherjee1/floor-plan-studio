import type { Camera, Object3D } from 'three';
import type { Id } from '../../types/model';

/** Everything in the 3D view that can move by itself. AnimationDriver runs them, once per frame. */

export interface Moment {
  dt: number;
  camera: Camera;
  /** Walking, or a film: things that open for people do so now. */
  visiting: boolean;
  /** The person asked their system for less movement. */
  calm: boolean;
}

export interface Mover {
  root: Object3D;
  /** Move on; true when the picture changed. */
  advance: (now: Moment) => boolean;
  /** Clicked. False when clicks mean nothing here. */
  toggle: () => boolean;
}

export const movers = new Set<Mover>();

export function addMover(m: Mover): () => void {
  movers.add(m);
  return () => void movers.delete(m);
}

/** Movers that belong to an entity, found by the tag on their ancestors. */
export function moversOf(id: Id): Mover[] {
  return [...movers].filter((m) => {
    for (let o: Object3D | null = m.root; o; o = o.parent) if (o.userData.ref) return o.userData.ref.id === id;
    return false;
  });
}

/** Hold an object at `matrix` without touching its position and rotation, which stay those of rest. */
export function holdAt(o: Object3D, write: (o: Object3D) => void): void {
  o.matrixAutoUpdate = false;
  write(o);
  o.matrixWorldNeedsUpdate = true;
}

export function letGo(o: Object3D): void {
  if (o.matrixAutoUpdate) return;
  o.matrixAutoUpdate = true;
  o.updateMatrix();
  o.matrixWorldNeedsUpdate = true;
}

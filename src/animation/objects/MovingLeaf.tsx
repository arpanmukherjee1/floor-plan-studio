import { useEffect, useRef, type ReactNode } from 'react';
import { Matrix4, Vector3, type Group, type Object3D } from 'three';
import type { ShellLeaf } from '../../render3d/shell/types';
import { useViewStore } from '../../state/viewStore';
import { addMover, holdAt, letGo, type Moment, type Mover } from './movers';
import { ease } from './timing';

const SECONDS = 0.9;
const OPENS_AT = 1.7; // m from the door

const eye = new Vector3();
const here = new Vector3();
const m = new Matrix4();

/** Door leaf: front doors open for whoever walks up, all of them on a click while looking around. */
class LeafMover implements Mover {
  private progress = 0;
  private clicked: boolean | null = null;

  constructor(readonly root: Object3D, private leaf: ShellLeaf) {
    root.userData.animated = true;
  }

  toggle(): boolean {
    const { cameraMode, editing } = useViewStore.getState().threeD;
    if (cameraMode === 'orbit' && editing) return false; // clicks select the door there
    this.clicked = !(this.clicked ?? this.progress > 0.5);
    return true;
  }

  advance({ dt, camera, visiting, calm }: Moment): boolean {
    if (!dt) return false;
    // the node's origin is the middle of the doorway, on the floor
    here.setFromMatrixPosition(this.root.parent!.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    const above = eye.y - here.y;
    const near = visiting && this.leaf.shut && above > 0 && above < 2.6 && Math.hypot(eye.x - here.x, eye.z - here.z) < OPENS_AT;
    if (near) this.clicked = null;
    const goal = (this.clicked ?? near) ? 1 : 0;
    if (this.progress === goal) return false;
    const step = calm ? 1 : dt / SECONDS;
    this.progress = goal ? Math.min(1, this.progress + step) : Math.max(0, this.progress - step);
    this.place(ease('smooth', this.progress));
    return true;
  }

  private place(u: number): void {
    const { move } = this.leaf;
    if (!u) return letGo(this.root);
    holdAt(this.root, ({ matrix }) => {
      if (move.kind === 'slide') return void matrix.makeTranslation(move.by * u, 0, 0);
      matrix.makeTranslation(move.x, 0, move.z).multiply(m.makeRotationY(move.angle * u)).multiply(m.makeTranslation(-move.x, 0, -move.z));
    });
  }
}

export function MovingLeaf({ leaf, children }: { leaf: ShellLeaf; children: ReactNode }) {
  const root = useRef<Group>(null);
  useEffect(() => {
    const group = root.current!;
    const remove = addMover(new LeafMover(group, leaf));
    return () => {
      remove();
      letGo(group);
    };
  }, [leaf]);
  return <group ref={root}>{children}</group>;
}

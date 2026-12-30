import { Frustum, Matrix4, Sphere, Vector3, type Object3D } from 'three';
import { partsExtents } from '../../objects/bounds';
import type { CustomObject, ObjectAnimation } from '../../types/model';
import { holdAt, letGo, type Moment, type Mover } from './movers';
import { buildRig, partMotion } from './pose';
import { advance, trackTime } from './timing';

const NEAR = 2.5; // m from the object's surroundings

const frustum = new Frustum();
const view = new Matrix4();
const motion = new Matrix4();
const world = new Sphere();
const eye = new Vector3();

/** Plays the animation of one placed object by moving its part meshes. React is not involved per frame. */
export class ObjectMover implements Mover {
  private meshes: { mesh: Object3D; chain: Parameters<typeof partMotion>[0] }[] = [];
  private anim: ObjectAnimation;
  private bounds: Sphere;
  private head = 0;
  private shown = -1;
  private on = false;

  constructor(readonly root: Object3D, object: CustomObject) {
    this.anim = object.animation!;
    const { min, max } = partsExtents(object.parts.filter((p) => !p.hidden));
    const [lo, hi] = [new Vector3(...min), new Vector3(...max)];
    // room for whatever moves out of the resting shape
    const reach = Math.max(0, ...this.anim.tracks.filter((t) => t.channel === 'move').flatMap((t) => t.keys.map((k) => Math.abs(k.v))));
    this.bounds = new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) * 0.75 + reach);
    const { chains } = buildRig(object.parts, this.anim);
    root.traverse((o) => {
      const chain = chains.get(o.userData.partId);
      if (!chain) return;
      o.userData.animated = true; // sceneSignature looks at the resting place
      this.meshes.push({ mesh: o, chain });
    });
  }

  toggle(): boolean {
    if (this.anim.trigger !== 'click') return false;
    this.on = !this.on;
    return true;
  }

  advance({ dt, camera, calm }: Moment): boolean {
    if (!dt) return false;
    const { trigger, repeat, duration } = this.anim;
    world.copy(this.bounds).applyMatrix4(this.root.matrixWorld);
    const near = trigger === 'near' && world.distanceToPoint(eye.setFromMatrixPosition(camera.matrixWorld)) < NEAR;
    const on = trigger === 'click' ? this.on : trigger === 'near' ? near : true;
    if (calm && trigger !== 'click') this.head = repeat === 'once' && on ? duration : 0;
    else this.head = advance(this.anim, this.head, dt, on);
    if (this.head === this.shown) return false;
    // out of the picture: time goes on, drawing can wait
    if (!frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)).intersectsSphere(world)) return false;
    this.show(this.head);
    return true;
  }

  /** Show the object as it is after `head` seconds. */
  show(head: number): void {
    this.shown = this.head = head;
    const t = trackTime(this.anim, head);
    for (const { mesh, chain } of this.meshes) {
      partMotion(chain, t, motion);
      holdAt(mesh, () => mesh.matrix.compose(mesh.position, mesh.quaternion, mesh.scale).premultiply(motion));
    }
  }

  dispose(): void {
    for (const { mesh } of this.meshes) {
      letGo(mesh);
      delete mesh.userData.animated;
    }
  }
}

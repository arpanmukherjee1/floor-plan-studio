import { Box3, Matrix4, Mesh, type Object3D, Vector3 } from 'three';
import { rotate } from '../../geometry/vec';
import type { EntityRef } from '../../types/model';
import type { Footprint } from './placement';
import { sameRef } from './editStore';

/** Outermost object tagged with this entity. */
export function findByRef(root: Object3D, ref: EntityRef): Object3D | null {
  if (root.userData.helper) return null;
  if (sameRef(root.userData.ref, ref)) return root;
  for (const c of root.children) {
    const hit = findByRef(c, ref);
    if (hit) return hit;
  }
  return null;
}

export const isAttached = (o: Object3D, root: Object3D): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === root) return true;
  return false;
};

const toLocal = new Matrix4();
const m = new Matrix4();
const part = new Box3();

/** Bounding box of everything drawn under `o`, in o's own space. */
export function localBox(o: Object3D): Box3 {
  o.updateWorldMatrix(true, true);
  toLocal.copy(o.matrixWorld).invert();
  const box = new Box3();
  o.traverseVisible((c) => {
    if (!(c instanceof Mesh) || !c.geometry.attributes.position) return;
    if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
    box.union(part.copy(c.geometry.boundingBox!).applyMatrix4(m.multiplyMatrices(toLocal, c.matrixWorld)));
  });
  return box;
}

/** Size and offset of an item as drawn, scale applied, independent of its position and rotation. */
export interface Extent {
  w: number;
  d: number;
  h: number;
  /** centre of the box relative to the item origin (x right, z front) and its bottom */
  cx: number;
  cz: number;
  bottom: number;
}

export function measure(o: Object3D): Extent | null {
  const b = localBox(o);
  if (b.isEmpty()) return null;
  const size = b.getSize(new Vector3()).multiply(o.scale);
  const c = b.getCenter(new Vector3()).multiply(o.scale);
  return { w: size.x, d: size.z, h: size.y, cx: c.x, cz: c.z, bottom: b.min.y * o.scale.y };
}

/** Plan footprint of an extent whose item origin sits at (x, z) turned by plan rotation r. */
export function footprintAt(e: Extent, x: number, z: number, r: number): Footprint {
  const c = rotate({ x: e.cx, y: e.cz }, r);
  return { center: { x: x + c.x, y: z + c.y }, rotation: r, w: e.w, d: e.d };
}

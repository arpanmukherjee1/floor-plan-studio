import { Mesh, SkinnedMesh, InstancedMesh, type Camera, type Intersection, type Object3D, Raycaster, Sphere, Vector2, Vector3 } from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import type { EntityRef } from '../../types/model';
import { isCutAway } from './Cutaway';
import type { Surface } from './editStore';

/** What is under the pointer: the nearest visible object and the entity its ancestors are tagged with. */
export interface Pick {
  ref: EntityRef | null;
  surface: Surface | null;
  /** Item material slot, when the renderer tags meshes with userData.slot. */
  slot: string | null;
  point: Vector3;
  normal: Vector3;
}

const raycaster = new Raycaster();
raycaster.firstHitOnly = true;
const ndc = new Vector2();
const HEAVY = 6000; // index entries above which a mesh gets a BVH

/** Scanned models have 10k-100k triangles; a BVH keeps hover picking under a millisecond. */
function accelerate(o: Mesh) {
  o.geometry.boundsTree ??= new MeshBVH(o.geometry, { indirect: true }); // indirect: leaves the shared index buffer alone
  o.raycast = acceleratedRaycast;
}

function isHeavy(o: Object3D): o is Mesh {
  if (!(o instanceof Mesh) || o instanceof SkinnedMesh || o instanceof InstancedMesh || o.raycast === acceleratedRaycast) return false;
  return (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) >= HEAVY;
}

const sphere = new Sphere();
/** Building the BVHs of a whole house takes seconds, so a mesh gets its own when a ray first comes near it. */
const raycastWhenNear: Mesh['raycast'] = function near(this: Mesh, ray, hits) {
  if (!this.geometry.boundingSphere) this.geometry.computeBoundingSphere();
  if (!ray.ray.intersectsSphere(sphere.copy(this.geometry.boundingSphere!).applyMatrix4(this.matrixWorld))) return;
  accelerate(this);
  this.raycast(ray, hits);
};

/** Idle work: gives the next heavy mesh its BVH ahead of time. False when all have one. */
export function accelerateNext(root: Object3D): boolean {
  const next = (o: Object3D): Mesh | null => {
    if (isHeavy(o)) return o;
    for (const c of o.children) {
      const found = next(c);
      if (found) return found;
    }
    return null;
  };
  const mesh = next(root);
  if (mesh) accelerate(mesh);
  return !!mesh;
}

export function aim(camera: Camera, el: HTMLElement, clientX: number, clientY: number) {
  const r = el.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray;
}

function usable(o: Object3D, root: Object3D, skip?: Object3D | null): boolean {
  for (let p: Object3D | null = o; p && p !== root; p = p.parent) {
    if (!p.visible || p.userData.helper || p === skip) return false;
    if (p.userData.ref && isCutAway(p.userData.ref.id)) return false;
  }
  return true;
}

function describe(hit: Intersection, root: Object3D): Pick {
  const out: Pick = { ref: null, surface: null, slot: null, point: hit.point, normal: new Vector3(0, 1, 0) };
  if (hit.face) out.normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
  for (let p: Object3D | null = hit.object; p && p !== root; p = p.parent) {
    out.surface ??= p.userData.surface ?? null;
    out.slot ??= p.userData.slot ?? null;
    // merged meshes know by triangle whose part it is
    const own: EntityRef | null | undefined = p.userData.ref ?? p.userData.refAt?.(hit.faceIndex);
    if (own) {
      out.ref = own;
      break;
    }
  }
  return out;
}

/** Nearest thing along the ray set by aim(), ignoring helpers, hidden objects and `skip`. */
export function pick(root: Object3D, skip?: Object3D | null): Pick | null {
  root.traverse((o) => {
    if (isHeavy(o)) o.raycast = raycastWhenNear;
  });
  const hit = raycaster.intersectObject(root, true).find((h) => h.object instanceof Mesh && usable(h.object, root, skip));
  return hit ? describe(hit, root) : null;
}

/** Where the ray set by aim() meets a helper such as the turning ring. */
export const hits = (o: Object3D | null): Vector3 | null => (o && raycaster.intersectObject(o, true)[0]?.point) ?? null;

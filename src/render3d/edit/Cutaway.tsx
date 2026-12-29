import { useEffect, type RefObject } from 'react';
import { Mesh, MeshBasicMaterial, type Camera, type Group, type Material, type Object3D } from 'three';
import { useThree } from '@react-three/fiber';
import { sideFaces } from '../../geometry/roomFaces';
import { dot, normalize, perp, sub } from '../../geometry/vec';
import { wallMid } from '../../geometry/walls';
import type { Floor, Id } from '../../types/model';

/**
 * Dollhouse view: outer walls between a raised camera and the rooms are not drawn, so you can see and
 * click what is inside. They keep casting shadows, and come back at eye level to show the facade.
 * The swap lasts only for the main camera's render; light probes and the photo renderer never see it.
 */
const INVISIBLE = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const RAISED = 0.4; // m above the wall tops

const cut = new Set<Id>();
/** Is this wall (or an opening in it) currently cut away? Picking must look through it. */
export const isCutAway = (id: Id): boolean => cut.has(id);

function update(floors: Floor[], camera: Camera) {
  cut.clear();
  const top = floors.length === 1 ? floors[0] : null; // stacked floors hide each other anyway
  if (!top || camera.position.y < top.elevation + top.height + RAISED) return;
  const eye = { x: camera.position.x, y: camera.position.z };
  for (const w of top.walls) {
    const left = top.rooms.some((r) => sideFaces(w, 'left', r.boundary));
    const right = top.rooms.some((r) => sideFaces(w, 'right', r.boundary));
    if (left === right) continue; // inner walls and free-standing ones stay
    const n = perp(normalize(sub(w.end, w.start)));
    if (dot(sub(eye, wallMid(w)), n) * (left ? -1 : 1) <= w.thickness) continue;
    cut.add(w.id);
    for (const o of top.openings) if (o.hostWallId === w.id) cut.add(o.id);
  }
}

function collect(o: Object3D, inside: boolean, out: Mesh[]) {
  const ref = o.userData.ref;
  if (ref?.type === 'item') return;
  const here = inside || (!!ref && cut.has(ref.id));
  if (here && o instanceof Mesh) out.push(o);
  for (const c of o.children) collect(c, here, out);
}

export function Cutaway({ root, floors }: { root: RefObject<Group | null>; floors: Floor[] }) {
  const scene = useThree((s) => s.scene);
  const main = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    const swapped: [Mesh, Material | Material[]][] = [];
    const restore = () => {
      for (const [m, mat] of swapped) if (m.material === INVISIBLE) m.material = mat;
      swapped.length = 0;
    };
    const { onBeforeRender, onAfterRender } = scene;
    scene.onBeforeRender = (...args) => {
      onBeforeRender.apply(scene, args);
      if (args[2] !== main || !root.current) return;
      update(floors, main);
      if (!cut.size) return;
      const meshes: Mesh[] = [];
      collect(root.current, false, meshes);
      for (const m of meshes) {
        swapped.push([m, m.material]);
        m.material = INVISIBLE;
      }
    };
    scene.onAfterRender = (...args) => {
      restore();
      onAfterRender.apply(scene, args);
    };
    invalidate();
    return () => {
      restore();
      cut.clear();
      scene.onBeforeRender = onBeforeRender;
      scene.onAfterRender = onAfterRender;
    };
  }, [scene, main, floors, root, invalidate]);
  return null;
}

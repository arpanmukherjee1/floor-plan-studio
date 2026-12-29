import { Plane, Vector3, type Object3D, type Ray } from 'three';
import { carried, ridersOf, surfaceUnder } from '../../catalog/placement';
import { getCatalogItem } from '../../catalog/registry';
import { moveItems } from '../../components/panels/itemActions';
import { clampOffset, DEFAULT_DIMS } from '../../geometry/openings';
import { dot, normalize, rotate, sub } from '../../geometry/vec';
import { wallLength } from '../../geometry/walls';
import { useProjectStore } from '../../state/projectStore';
import type { CatalogMount, Floor, ItemSource, Opening, PlacedItem, Transform, Wall } from '../../types/model';
import { useEditStore } from './editStore';
import { obstacles } from './obstacles';
import type { Pick } from './pick';
import { facing, mountOnWall, rotationNearWall, sideOf, snapAngle, snapToWalls } from './placement';
import { findByRef, footprintAt, measure, type Extent } from './sceneRefs';

/**
 * Pointer gestures on items. A session moves the three.js object directly while the pointer is down and
 * writes the document once at the end, so a drag is one undo step and never re-renders the scene.
 */
export interface Session {
  move: (ray: Ray, pick: (skip: Object3D) => Pick | null, mods: { alt: boolean; shift: boolean }) => void;
  commit: () => void;
  cancel: () => void;
}

export function mountOf(source: ItemSource): CatalogMount {
  if (source.kind === 'catalog') return getCatalogItem(source.catalogItemId)?.mount ?? 'floor';
  if (source.kind === 'custom') return useProjectStore.getState().doc.customObjects.find((o) => o.id === source.customObjectId)?.mount ?? 'floor';
  return 'floor';
}

const onPlane = (ray: Ray, y: number): Vector3 | null => ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -y), new Vector3());

const wallOf = (p: Pick | null, floor: Floor) => (p?.ref?.type === 'wall' ? floor.walls.find((w) => w.id === p.ref!.id) : undefined);

/** Snap an item origin so its drawn footprint sits flush with nearby walls. */
function snapOrigin(e: Extent, x: number, z: number, r: number, floor: Floor): { x: number; z: number } {
  const f = footprintAt(e, x, z, r);
  const c = snapToWalls(f, floor.walls);
  return { x: x + c.x - f.center.x, z: z + c.y - f.center.y };
}

const customObjects = () => useProjectStore.getState().doc.customObjects;
const centimetres = (v: number) => Math.round(v * 100) / 100;

interface Pose {
  x: number;
  y: number;
  z: number;
  r: number;
}

function transformOf(item: PlacedItem, t: Pose): Transform {
  return { ...item.transform, position: { x: t.x, y: t.y, z: t.z }, rotationY: t.r };
}

/** Shows an item, and whatever stands on it, somewhere else without touching the document. */
function previewer(root: Object3D, o: Object3D, item: PlacedItem, floor: Floor): (t: Pose) => void {
  const riders = ridersOf(item, floor.items, customObjects()).map((rider) => ({ rider, object: findByRef(root, { type: 'item', id: rider.id }) }));
  const y0 = mountOf(item.source) === 'surface' ? floor.elevation : o.position.y - item.transform.position.y; // see itemElevation
  return (t) => {
    o.position.set(t.x, y0 + t.y, t.z);
    o.rotation.y = -t.r;
    for (const { rider, object } of riders) {
      const { position: p, rotationY } = carried(rider.transform, item.transform, transformOf(item, t));
      object?.position.setX(p.x).setZ(p.z);
      if (object) object.rotation.y = -rotationY;
    }
  };
}

/** 0, meaning "on whatever is below", when that is where it stands; the height itself on shelves and in nooks. */
function restingHeight(item: PlacedItem, floor: Floor): number {
  const { y } = item.transform.position;
  return Math.abs(y - surfaceUnder(item, floor.items, customObjects())) < 0.03 ? 0 : y;
}

/** Drag an item: over the floor, along walls, or across surfaces, depending on how it is mounted. */
export function moveSession(root: Object3D, o: Object3D, item: PlacedItem, floor: Floor, grab: Vector3): Session {
  const e = measure(o)!;
  const mount = mountOf(item.source);
  const { position: p, rotationY } = item.transform;
  // small things are dragged by the height they are seen at, whatever they stand on
  const start = { x: p.x, y: mount === 'surface' ? o.position.y - floor.elevation : p.y, z: p.z, r: rotationY };
  let now = { ...start };
  const preview = previewer(root, o, item, floor);
  const hitsSomething = obstacles(root, floor, item.id);
  // where the item was grabbed, seen from its own origin: sideways and out from its back
  const held = rotate({ x: grab.x - p.x, y: grab.z - p.z }, -rotationY);
  const out = held.y - (e.cz - e.d / 2);

  return {
    move(ray, pick, { alt }) {
      if (mount === 'wall') {
        const hit = pick(o);
        const wall = wallOf(hit, floor);
        if (!hit || !wall) return;
        if (Math.abs(hit.normal.y) > 0.5) return; // top of the wall
        // follow the pointer at the depth of the grabbed point, not at the wall behind it
        const front = new Plane().setFromNormalAndCoplanarPoint(hit.normal, hit.point.clone().addScaledVector(hit.normal, out));
        const at = ray.intersectPlane(front, new Vector3()) ?? hit.point;
        const right = rotate({ x: 1, y: 0 }, facing({ x: hit.normal.x, y: hit.normal.z }));
        const shift = e.cx - held.x;
        const m = mountOnWall({ x: at.x + right.x * shift, y: at.z + right.y * shift }, wall, sideOf({ x: ray.origin.x, y: ray.origin.z }, wall), e.w, e.d);
        const c = rotate({ x: e.cx, y: e.cz }, m.rotation);
        const y = Math.min(floor.height - e.bottom - e.h, Math.max(-e.bottom, at.y + start.y - grab.y));
        now = { x: m.center.x - c.x, z: m.center.y - c.y, y: centimetres(y), r: m.rotation };
      } else {
        const hit = mount === 'surface' ? pick(o) : null;
        if (hit && hit.normal.y > 0.8) {
          now = { ...now, x: hit.point.x, z: hit.point.z, y: Math.max(0, hit.point.y - floor.elevation) };
        } else {
          const at = onPlane(ray, grab.y);
          if (!at || at.distanceTo(grab) > 60) return;
          let x = centimetres(start.x + at.x - grab.x);
          let z = centimetres(start.z + at.z - grab.z);
          if (!alt && mount === 'floor') ({ x, z } = snapOrigin(e, x, z, now.r, floor));
          now = { ...now, x, z };
        }
      }
      preview(now);
      useEditStore.getState().setBlocked(mount !== 'wall' && hitsSomething(e, now.x, now.y, now.z, now.r));
    },
    commit: () => {
      const to = transformOf(item, now);
      if (mount === 'surface') to.position.y = restingHeight({ ...item, transform: to }, floor);
      moveItems(floor, [{ item, to }]);
    },
    cancel: () => preview(start),
  };
}

/** Turn an item around its origin by dragging the ring. */
export function rotateSession(root: Object3D, o: Object3D, item: PlacedItem, floor: Floor, grab: Vector3): Session {
  const e = measure(o)!;
  const { position: p, rotationY } = item.transform;
  const angle = (v: Vector3) => Math.atan2(v.z - p.z, v.x - p.x);
  const from = angle(grab);
  const hitsSomething = obstacles(root, floor, item.id);
  let r = rotationY;
  const seenY = mountOf(item.source) === 'surface' ? o.position.y - floor.elevation : p.y;
  const preview = previewer(root, o, item, floor);
  return {
    move(ray, _pick, { shift }) {
      const at = onPlane(ray, grab.y);
      if (!at) return;
      r = snapAngle(rotationY + angle(at) - from, shift);
      preview({ ...p, y: seenY, r });
      useEditStore.getState().setBlocked(hitsSomething(e, p.x, p.y, p.z, r));
    },
    commit: () => moveItems(floor, [{ item, to: transformOf(item, { ...p, r }) }]),
    cancel: () => preview({ ...p, y: seenY, r: rotationY }),
  };
}

/** Where a new item would land for this pointer ray; null when it can't go there. */
export function placeAt(source: ItemSource, e: Extent, floor: Floor, ray: Ray, hit: Pick | null, turn: number, free: boolean) {
  const mount = mountOf(source);
  const wall = wallOf(hit, floor);
  if (mount === 'wall') {
    if (!hit || !wall) return null;
    const m = mountOnWall({ x: hit.point.x, y: hit.point.z }, wall, sideOf({ x: ray.origin.x, y: ray.origin.z }, wall), e.w, e.d);
    const c = rotate({ x: e.cx, y: e.cz }, m.rotation);
    const y = Math.min(floor.height - e.bottom - e.h, Math.max(-e.bottom, hit.point.y - floor.elevation - e.bottom - e.h / 2));
    return { x: m.center.x - c.x, y: centimetres(y), z: m.center.y - c.y, r: m.rotation };
  }
  if (mount === 'surface' && hit && hit.normal.y > 0.8) return { x: hit.point.x, y: Math.max(0, hit.point.y - floor.elevation), z: hit.point.z, r: turn };

  if (wall && hit && mount === 'floor') {
    // pointing at a wall means "against this wall"
    const side = sideOf({ x: ray.origin.x, y: ray.origin.z }, wall);
    const m = mountOnWall({ x: hit.point.x, y: hit.point.z }, wall, side, e.w, e.d);
    const c = rotate({ x: e.cx, y: e.cz }, m.rotation);
    const at = snapOrigin(e, m.center.x - c.x, m.center.y - c.y, m.rotation, floor);
    return { ...at, y: 0, r: m.rotation + turn };
  }
  const at = onPlane(ray, floor.elevation);
  if (!at || at.length() > 200) return null;
  const x = centimetres(at.x);
  const z = centimetres(at.z);
  const r = (free || mount !== 'floor' ? 0 : (rotationNearWall({ x, y: z }, e.d, floor.walls) ?? defaultFacing(ray))) + turn;
  return { ...(free || mount !== 'floor' ? { x, z } : snapOrigin(e, x, z, r, floor)), y: 0, r };
}

/** In the open, new furniture faces the viewer, squared to the plan axes. */
function defaultFacing(ray: Ray): number {
  const back = facing(normalize({ x: -ray.direction.x, y: -ray.direction.z }));
  return Math.round(back / (Math.PI / 2)) * (Math.PI / 2);
}

/** Slide a door or window along its wall (Alt: 1 cm steps). The wall is only rebuilt on release. */
export function openingSession(opening: Opening, wall: Wall, floor: Floor, grab: Vector3): Session {
  const dir = normalize(sub(wall.end, wall.start));
  const normal = new Vector3(-dir.y, 0, dir.x);
  const face = new Plane().setFromNormalAndCoplanarPoint(normal, grab);
  const along = (p: Vector3) => dot(sub({ x: p.x, y: p.z }, wall.start), dir);
  const held = along(grab) - opening.offset;
  let offset = opening.offset;
  const { setOpeningPreview } = useEditStore.getState();
  return {
    move(ray, _pick, { alt }) {
      const at = ray.intersectPlane(face, new Vector3());
      if (!at) return;
      const step = alt ? 100 : 20;
      offset = clampOffset(Math.round((along(at) - held) * step) / step, opening.width, wallLength(wall));
      setOpeningPreview({ ...opening, offset });
    },
    commit() {
      setOpeningPreview(null);
      useProjectStore.getState().updateOpening(floor.id, opening.id, { offset });
    },
    cancel: () => setOpeningPreview(null),
  };
}

/** The door or window that a click on this wall would add, or null when there is no room for it. */
export function openingAt(kind: 'door' | 'window', hit: Pick | null, floor: Floor): Omit<Opening, 'id'> | null {
  const wall = wallOf(hit, floor);
  const size = DEFAULT_DIMS[kind];
  if (!wall || !hit || wallLength(wall) < size.width + 0.1) return null;
  const along = dot(sub({ x: hit.point.x, y: hit.point.z }, wall.start), normalize(sub(wall.end, wall.start)));
  return { kind, hostWallId: wall.id, offset: clampOffset(Math.round(along * 20) / 20, size.width, wallLength(wall)), ...size };
}

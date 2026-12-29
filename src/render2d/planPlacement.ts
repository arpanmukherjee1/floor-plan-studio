import { getCatalogItem } from '../catalog/registry';
import { nearestWall } from '../geometry/openings';
import { normalize, sub } from '../geometry/vec';
import { mountOnWall, rotationNearWall, sideOf, snapToWalls } from '../render3d/edit/placement';
import type { ProjectDoc } from '../state/projectStore';
import { useProjectStore } from '../state/projectStore';
import type { CatalogMount, Floor, PlacedItem, Transform, Vec2 } from '../types/model';
import { itemFootprint } from './itemFootprint';

/** Where furniture lands on the plan: flush with walls, hung on them, or on a 5 cm raster. Same rules as in 3D. */

type Doc = Pick<ProjectDoc, 'uploadedAssets' | 'customObjects'>;

const REACH = 0.8; // m from a wall within which pictures and wall cabinets jump onto it

function mountOf(item: Pick<PlacedItem, 'source'>, doc: Doc): CatalogMount {
  const s = item.source;
  if (s.kind === 'catalog') return getCatalogItem(s.catalogItemId)?.mount ?? 'floor';
  return (s.kind === 'custom' && doc.customObjects.find((o) => o.id === s.customObjectId)?.mount) || 'floor';
}

function raster(p: Vec2): Vec2 {
  const step = useProjectStore.getState().settings.snap.grid ? 20 : 100; // steps per metre
  return { x: Math.round(p.x * step) / step, y: Math.round(p.y * step) / step };
}

/** Transform of an item whose centre is dragged to `to`. `free` switches the magnets off. */
export function movedTo(item: PlacedItem, to: Vec2, floor: Floor, doc: Doc, free: boolean): Transform {
  const t = item.transform;
  const { w, d } = itemFootprint(item, doc);
  const place = (p: Vec2, rotationY = t.rotationY): Transform => ({ ...t, position: { ...t.position, x: p.x, z: p.y }, rotationY });
  if (free) return place(to);
  const mount = mountOf(item, doc);
  if (mount === 'wall') {
    const hit = nearestWall(to, floor.walls, REACH);
    if (!hit) return place(raster(to));
    const m = mountOnWall(hit.point, hit.wall, sideOf(to, hit.wall), w, d);
    return place(m.center, m.rotation);
  }
  const at = raster(to);
  if (mount !== 'floor' || !useProjectStore.getState().settings.snap.endpoint) return place(at);
  return place(snapToWalls({ center: at, rotation: t.rotationY, w, d }, floor.walls));
}

/** Transform for a new item dropped at `to`, turned by the user by `turn`. */
export function landing(source: PlacedItem['source'], to: Vec2, turn: number, floor: Floor, doc: Doc, free: boolean): Transform {
  const upright: PlacedItem = { id: '', source, transform: { position: { x: 0, y: 0, z: 0 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } };
  const { d } = itemFootprint(upright, doc);
  const back = !free && mountOf(upright, doc) === 'floor' ? (rotationNearWall(to, d, floor.walls) ?? 0) : 0;
  upright.transform.rotationY = back + turn;
  const t = movedTo(upright, to, floor, doc, free);
  return mountOf(upright, doc) === 'wall' && t.rotationY !== upright.transform.rotationY ? { ...t, rotationY: t.rotationY + turn } : t;
}

/** Angle that points an item's front from its centre to a plan point. */
export const facingPoint = (centre: Vec2, p: Vec2): number => {
  const v = normalize(sub(p, centre));
  return Math.atan2(-v.x, v.y);
};

import { DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { newId } from '../lib/id';
import { DEFAULT_DIMS } from '../geometry/openings';
import type { DraftItem, DraftOpening, DraftWall, PlanDraft } from '../scan/types';
import type { FoundPlan, PlanScale } from './types';

/** Found lines in pixels -> the draft that is corrected on screen: metres, with the building's top left corner at 0,0. */

const DEFAULT_HEIGHT = 2.6;
const cm = (v: number) => Math.round(v * 100) / 100;

export function toDraft(found: FoundPlan, scale: PlanScale): PlanDraft {
  const k = scale.metresPerPixel;
  const points = found.walls.flatMap((w) => [w.start, w.end]);
  const x0 = points.length ? Math.min(...points.map((p) => p.x)) : 0;
  const y0 = points.length ? Math.min(...points.map((p) => p.y)) : 0;
  const point = (p: { x: number; y: number }) => ({ x: cm((p.x - x0) * k), y: cm((p.y - y0) * k) });
  const walls: DraftWall[] = [];
  const openings: DraftOpening[] = [];
  for (const w of found.walls) {
    const known = w.style !== 'line';
    const wall: DraftWall = {
      id: newId(),
      confidence: w.confidence,
      include: true,
      start: point(w.start),
      end: point(w.end),
      thickness: known ? Math.max(0.05, cm(w.thickness * k)) : 0.12,
      measuredThickness: known,
    };
    walls.push(wall);
    for (const o of w.openings) {
      const kind = o.kind === 'gap' ? 'opening' : o.kind;
      const { height, sillHeight } = DEFAULT_DIMS[kind];
      openings.push({
        id: newId(),
        confidence: o.confidence,
        include: true,
        wallId: wall.id,
        kind,
        offset: cm(((o.from + o.to) / 2) * k),
        width: cm((o.to - o.from) * k),
        height,
        sillHeight,
        ...(kind === 'door' ? { flipHinge: !!o.flipHinge, flipFacing: !!o.flipFacing } : {}),
      });
    }
  }
  const items = found.stairs.map((s): DraftItem => ({
    id: newId(),
    confidence: 0.7,
    include: true,
    catalogItemId: 'stairs',
    center: point(s.at),
    size: { w: cm(s.across * k), d: cm(s.run * k), h: DEFAULT_HEIGHT },
    rotation: s.vertical ? 0 : Math.PI / 2,
  }));
  return {
    walls,
    openings,
    items,
    height: DEFAULT_HEIGHT,
    heightMeasured: false,
    floorMaterialId: DEFAULT_FLOOR_MATERIAL_ID,
    roomFloors: [],
    paints: [],
    placement: { offset: { x: -x0 * k, y: 0, z: -y0 * k }, rotation: 0, scale: k },
    warnings: [],
  };
}


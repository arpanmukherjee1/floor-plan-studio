import { doorStyle } from '../geometry/openings';
import type { Building, FenceRun, Opening, Site, SiteZone, SiteZoneKind, Vec2 } from '../types/model';
import { closestPointOnSegment, dist, dot, lerp, normalize, sub } from '../geometry/vec';
import { FENCE_DEFAULTS, ZONE_DEFAULTS } from './constants';
import { groundOutlines } from './geometry/buildingOutline';
import { boundsOf, orient } from './geometry/polygon';

/**
 * One-click gardens. Each preset is laid out in a frame around the building: `u` to the right and
 * `v` towards the street (the side with the front door), both from the building's centre.
 */

export type PresetId = 'modern' | 'courtyard' | 'suburban';

export const PRESETS: { id: PresetId; name: string; hint: string }[] = [
  { id: 'modern', name: 'Modern garden', hint: 'Deck, pool, slatted screens' },
  { id: 'courtyard', name: 'Courtyard', hint: 'Walled patio with raised beds' },
  { id: 'suburban', name: 'Suburban front', hint: 'Driveway, picket fence, hedges' },
];

export interface PresetLayout {
  zones: Omit<SiteZone, 'id'>[];
  fences: Omit<FenceRun, 'id'>[];
  site: Pick<Site, 'roof' | 'facadeMaterialId' | 'groundMaterialId'>;
}

interface Frame {
  /** Half size of the building along u and v. */
  w: number;
  d: number;
  /** u of the front door. */
  door: number;
  at: (u: number, v: number) => Vec2;
}

export function buildPreset(id: PresetId, building: Building): PresetLayout {
  return LAYOUTS[id](frameOf(building));
}

function frameOf(building: Building): Frame {
  const outline = groundOutlines(building)[0] ?? [
    { x: -4, y: -3 },
    { x: 4, y: -3 },
    { x: 4, y: 3 },
    { x: -4, y: 3 },
  ];
  const b = boundsOf(outline);
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  const entrance = frontDoor(building, outline);
  // street side = outside of the wall that holds the front door, snapped to the plan's axes
  const out = entrance?.outward ?? { x: 0, y: 1 };
  const v = Math.abs(out.x) > Math.abs(out.y) ? { x: Math.sign(out.x), y: 0 } : { x: 0, y: Math.sign(out.y) || 1 };
  const u = { x: v.y, y: -v.x };
  const halfX = (b.maxX - b.minX) / 2;
  const halfY = (b.maxY - b.minY) / 2;
  return {
    w: v.x ? halfY : halfX,
    d: v.x ? halfX : halfY,
    door: entrance ? dot(sub(entrance.at, c), u) : 0,
    at: (pu, pv) => ({ x: c.x + u.x * pu + v.x * pv, y: c.y + u.y * pu + v.y * pv }),
  };
}

/** First door in an outside wall. */
/** The entrance: an ordinary outside door. Glazed and sliding ones lead to the garden and only count when there is no other. */
function frontDoor(building: Building, outline: Vec2[]): { at: Vec2; outward: Vec2 } | null {
  const floor = building.floors.find((f) => f.walls.length >= 3);
  const toGarden = (o: Opening) => Number(['sliding', 'glazed'].includes(doorStyle(o)));
  for (const o of [...(floor?.openings ?? [])].sort((a, b) => toGarden(a) - toGarden(b))) {
    const wall = floor!.walls.find((w) => w.id === o.hostWallId);
    if (o.kind !== 'door' || !wall) continue;
    const at = lerp(wall.start, wall.end, o.offset / (dist(wall.start, wall.end) || 1));
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i];
      const b = outline[(i + 1) % outline.length];
      if (dist(at, closestPointOnSegment(at, a, b).point) > wall.thickness / 2 + 0.05) continue;
      const d = normalize(sub(b, a));
      return { at, outward: { x: d.y, y: -d.x } };
    }
  }
  return null;
}

/** Collects zones and fences given in frame coordinates. */
class Layout {
  zones: PresetLayout['zones'] = [];
  fences: PresetLayout['fences'] = [];
  constructor(private f: Frame) {}

  zone(kind: SiteZoneKind, u0: number, v0: number, u1: number, v1: number, patch: Partial<SiteZone> = {}): void {
    if (Math.abs(u1 - u0) < 0.3 || Math.abs(v1 - v0) < 0.3) return;
    this.shape(kind, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], patch);
  }
  shape(kind: SiteZoneKind, uv: [number, number][], patch: Partial<SiteZone> = {}): void {
    const { name, height, materialId } = ZONE_DEFAULTS[kind];
    this.zones.push({ kind, name, height, materialId, ...patch, boundary: orient(uv.map(([u, v]) => this.f.at(u, v))) });
  }
  tree(u: number, v: number, size = 1.1, patch: Partial<SiteZone> = {}): void {
    this.zone('bed', u - size / 2, v - size / 2, u + size / 2, v + size / 2, { name: 'Tree', height: 0.06, ...patch });
  }
  fence(style: FenceRun['style'], uv: [number, number][], patch: Partial<FenceRun> = {}): void {
    const { height, materialId } = FENCE_DEFAULTS[style];
    this.fences.push({ style, height, materialId, ...patch, points: uv.map(([u, v]) => this.f.at(u, v)) });
  }
  done(site: PresetLayout['site']): PresetLayout {
    return { zones: this.zones, fences: this.fences, site };
  }
}

const LAYOUTS: Record<PresetId, (f: Frame) => PresetLayout> = {
  modern(f) {
    const l = new Layout(f);
    const { w, d, door } = f;
    const [left, right, back, front] = [-w - 4, w + 5.5, -d - 10.5, d + 7];
    // garden side
    l.zone('deck', -w, -d - 3.4, w * 0.45, -d, { height: 0.05 });
    l.zone('patio', w * 0.45, -d - 3.4, w + 1.2, -d);
    const poolEnd = Math.min(w + 3.4, -w + 1.4 + 8);
    l.zone('pool', poolEnd - 7, -d - 8, poolEnd, -d - 4.8);
    l.zone('bed', left + 0.35, back + 0.35, right - 0.35, back + 1.7);
    l.zone('bed', left + 0.35, back + 2.2, left + 1.6, -d - 1.5);
    l.tree(w + 3.6, -d - 2.4, 1.2);
    // street side
    l.zone('path', door - 0.75, d, door + 0.75, front, { materialId: 'mat.tile.slate' });
    l.zone('gravel', door - 0.75 - 1.3, d, door - 0.75, front - 1.6);
    // no bed on a side where the door leaves no room for one
    if (w > door + 1.1) l.zone('bed', door + 0.75, d + 0.45, w, d + 1.7);
    if (door > -w + 2.5) l.zone('bed', -w, d + 0.45, door - 2.1, d + 1.7);
    l.tree(door + 3.2, d + 4.3, 1.2);
    l.tree(Math.max(-w - 1, door - 4.2), d + 4.6, 1.2);
    l.fence('slat', [[-w - 0.05, -d + 1], [left, -d + 1], [left, back], [right, back], [right, -d + 1], [w + 0.05, -d + 1]], { height: 1.8 });
    l.fence('hedge', [[door - 2.4, front], [left, front], [left, -d + 1.6]], { height: 0.9 });
    l.fence('hedge', [[door + 1.2, front], [right, front], [right, -d + 1.6]], { height: 0.9 });
    return l.done({
      groundMaterialId: 'mat.ground.grass',
      facadeMaterialId: 'mat.plaster.stucco',
      roof: { kind: 'flat', pitchDeg: 30, overhang: 0.35, materialId: 'mat.roof.grey' },
    });
  },

  courtyard(f) {
    const l = new Layout(f);
    const { w, d, door } = f;
    const [side, back, front] = [w + 3, -d - 7.5, d + 4.5];
    l.zone('patio', -w - 0.4, -d - 4.6, w + 0.4, -d, { materialId: 'mat.paving.patterned' });
    l.zone('gravel', -side + 1.3, back + 1.3, side - 1.3, -d - 4.6);
    l.tree(-w * 0.45, -d - 6, 1.5, { height: 0.42, materialId: 'mat.plaster.stucco' });
    l.tree(w * 0.45, -d - 6, 1.5, { height: 0.42, materialId: 'mat.plaster.stucco' });
    // raised beds against the walls
    l.zone('bed', -side + 0.2, back + 0.2, side - 0.2, back + 1.3, { height: 0.42, materialId: 'mat.plaster.stucco' });
    l.zone('bed', -side + 0.2, back + 1.35, -side + 1.3, -d, { height: 0.42, materialId: 'mat.plaster.stucco' });
    l.zone('bed', side - 1.3, back + 1.35, side - 0.2, -d, { height: 0.42, materialId: 'mat.plaster.stucco' });
    l.zone('path', door - 0.8, d, door + 0.8, front, { materialId: 'mat.paving.patterned' });
    l.zone('bed', door + 0.8, d + 0.05, w, d + 1.1, { height: 0.2 });
    l.zone('bed', -w, d + 0.05, door - 0.8, d + 1.1, { height: 0.2 });
    l.tree(door + 2.8, d + 2.9, 1.3);
    l.fence('wall', [[-side, -d + 0.8], [-side, back], [side, back], [side, -d + 0.8]], { height: 1.9 });
    l.fence('wall', [[door - 1, front], [-side, front], [-side, -d + 0.8], [-w - 0.1, -d + 0.8]], { height: 1.1 });
    l.fence('wall', [[door + 1, front], [side, front], [side, -d + 0.8], [w + 0.1, -d + 0.8]], { height: 1.1 });
    return l.done({
      groundMaterialId: 'mat.ground.grass',
      facadeMaterialId: 'mat.plaster.stucco',
      roof: { kind: 'hip', pitchDeg: 24, overhang: 0.5, materialId: 'mat.roof.clay' },
    });
  },

  suburban(f) {
    const l = new Layout(f);
    const { w, d, door } = f;
    // drive on the side with more room next to the door
    const s = door > 0 ? -1 : 1;
    const [front, back, side] = [d + 7.5, -d - 9, w + 4.4];
    const drive0 = s * (w + 0.5);
    const drive1 = s * (w + 3.7);
    l.zone('driveway', drive0, -d + 1.5, drive1, front + 2.4);
    l.zone('path', door - 0.6, d, door + 0.6, front + 0.6);
    l.zone('path', -90, front + 0.6, 90, front + 2.4, { name: 'Pavement', height: 0.045 });
    l.zone('driveway', -90, front + 2.6, 90, front + 8.6, { name: 'Street', height: 0.01 });
    l.zone('bed', s * w, d + 0.05, door + s * 0.95, d + 1.35);
    l.zone('bed', -s * w, d + 0.05, door - s * 0.95, d + 1.35);
    l.tree(-s * (w * 0.75), d + 4.4, 1.3);
    l.zone('patio', -w * 0.7, -d - 3.6, w * 0.7, -d);
    l.zone('bed', -side + 0.4, back + 0.4, side - 0.4, back + 1.8);
    l.tree(-w * 0.8, -d - 5.6, 1.3);
    const gate = drive0 - s * 0.25;
    l.fence('picket', [[door + s * 0.8, front], [gate, front]]);
    l.fence('picket', [[door - s * 0.8, front], [-s * side, front], [-s * side, -d + 1]]);
    l.fence('hedge', [[-s * side, -d + 0.6], [-s * side, back], [s * side, back], [s * side, front - 0.3]], { height: 1.6 });
    return l.done({
      groundMaterialId: 'mat.ground.grass',
      facadeMaterialId: 'mat.brick.red',
      roof: { kind: 'gable', pitchDeg: 35, overhang: 0.45, materialId: 'mat.roof.grey' },
    });
  },
};

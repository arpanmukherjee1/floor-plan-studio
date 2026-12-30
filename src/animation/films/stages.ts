import type { ProjectDoc } from '../../state/projectStore';
import { groundOutlines } from '../../site/geometry/buildingOutline';
import { pointInPolygon } from '../../geometry/roomFaces';
import type { Floor, MemberKind, PlacedItem } from '../../types/model';

/** The order a building goes up in: which stage has which share of `build` 0..1. Pure maths. */

export type StageKey = 'footings' | 'structure' | 'slab' | 'walls' | 'openings' | 'roof' | 'services' | 'furniture' | 'garden';

export interface Stage {
  key: StageKey;
  /** Storey it belongs to, or -1 for the whole building. */
  storey: number;
  label: string;
  from: number;
  to: number;
}

/** Share of the time, and what to call it. */
const STAGES: Record<StageKey, [weight: number, label: string]> = {
  footings: [1, 'Foundations'],
  structure: [1.6, 'Frame'],
  slab: [1, 'Floor'],
  walls: [2, 'Walls'],
  openings: [1.2, 'Doors and windows'],
  roof: [1.4, 'Roof'],
  services: [2, 'Wiring, water and drains'],
  furniture: [2, 'Furniture'],
  garden: [1.6, 'Garden'],
};

export const isFooting = (kind: MemberKind): boolean => kind === 'footing' || kind === 'stripFooting';

/** Garden furniture comes with the garden. */
export function outdoors(doc: Pick<ProjectDoc, 'building'>): (item: PlacedItem) => boolean {
  const outlines = groundOutlines(doc.building);
  return ({ transform: { position: p } }) => outlines.length > 0 && !outlines.some((o) => pointInPolygon({ x: p.x, y: p.z }, o));
}

export function buildStages({ building, site }: Pick<ProjectDoc, 'building' | 'site'>): Stage[] {
  const { floors } = building;
  const outside = outdoors({ building });
  const walled = floors.some((f) => f.walls.length);
  const members = floors.flatMap((f) => f.structure ?? []);
  const items = floors.flatMap((f) => f.items);
  const list: { key: StageKey; storey: number; label: string }[] = [];
  const add = (key: StageKey, present: boolean, storey = -1, name = '') => present && list.push({ key, storey, label: STAGES[key][1] + name });
  add('footings', walled || members.some((m) => isFooting(m.kind)));
  floors.forEach((f: Floor, i) => {
    const name = floors.length > 1 ? `, ${f.name.toLowerCase()}` : '';
    add('structure', !!f.structure?.some((m) => !isFooting(m.kind)), i, name);
    add('slab', f.rooms.length > 0, i, name);
    add('walls', f.walls.length > 0, i, name);
    add('openings', f.openings.length > 0, i, name);
  });
  add('roof', walled && (site.roof.kind !== 'none' || floors.some((f) => f.rooms.length > 0)));
  add('services', floors.some((f) => f.services?.points.length || f.services?.runs.length));
  add('furniture', items.some((i) => !outside(i)));
  add('garden', site.zones.length > 0 || site.fences.length > 0 || items.some(outside));
  const total = list.reduce((s, x) => s + STAGES[x.key][0], 0);
  let at = 0;
  return list.map((x) => {
    const from = at / total;
    at += STAGES[x.key][0];
    return { ...x, from, to: at / total };
  });
}

/** How far a stage is at `build`, 0..1. A stage the building doesn't have counts as done. */
export function stageProgress(stages: Stage[], build: number, key: StageKey, storey = -1): number {
  const s = stages.find((x) => x.key === key && x.storey === storey);
  if (!s) return build > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, (build - s.from) / (s.to - s.from)));
}

const LIFT = 0.14; // share of the time inside spent lifting the roof off, and again putting it back

/** How far the roof is on. It comes off while pipes and furniture go in, or nobody would see them. */
export function roofProgress(stages: Stage[], build: number): number {
  const on = stageProgress(stages, build, 'roof');
  const inside = stages.filter((s) => s.key === 'services' || s.key === 'furniture');
  if (!inside.length || build <= inside[0].from) return on;
  const from = inside[0].from;
  const { to } = inside[inside.length - 1];
  const u = (build - from) / (to - from);
  return u >= 1 ? 1 : Math.max(0, 1 - u / LIFT, 1 - (1 - u) / LIFT);
}

/** One of `count` things that arrive one after the other, each taking a while. */
export function staggered(progress: number, index: number, count: number): number {
  const span = Math.max(0.3, 1 / Math.max(1, count));
  const start = count > 1 ? (index / (count - 1)) * (1 - span) : 0;
  return Math.min(1, Math.max(0, (progress - start) / (count > 1 ? span : 1)));
}

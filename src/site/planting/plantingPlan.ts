import type { BedPlanting, SiteZone, Vec2 } from '../../types/model';
import { area, boundsOf, orient } from '../geometry/polygon';
import { between, scatter, seeded, type Random } from '../geometry/random';

/** Decides which plants grow where in a bed. Pure and repeatable: the same bed always looks the same. */

export type PlantKind =
  | 'maple'
  | 'olive'
  | 'birch'
  | 'cherry'
  | 'cypress'
  | 'laurel'
  | 'photinia'
  | 'lavender'
  | 'grass'
  | 'box'
  | 'daisy'
  | 'echinacea'
  | 'cover';

export const TREES = ['maple', 'olive', 'birch', 'cherry', 'cypress'] as const satisfies PlantKind[];
type Tree = (typeof TREES)[number];

export interface Plant {
  kind: PlantKind;
  x: number;
  y: number;
  turn: number;
  scale: number;
  /** Clear radius around the stem, m. */
  r: number;
}

/** Small squarish beds are tree pits: one tree and some underplanting. */
export function isTreePit(zone: Pick<SiteZone, 'boundary'>): boolean {
  const b = boundsOf(zone.boundary);
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  return area(zone.boundary) < 4.5 && Math.max(w, h) < 1.7 * Math.min(w, h);
}

/** The choices of the Site panel. */
export const PLANTINGS: { value: BedPlanting; label: string }[] = [
  { value: 'mixed', label: 'Mixed border' },
  { value: 'lavender', label: 'Lavender' },
  { value: 'grasses', label: 'Ornamental grasses' },
  { value: 'flowers', label: 'Flowers' },
  { value: 'shrubs', label: 'Shrubs' },
  { value: 'box', label: 'Box balls' },
  { value: 'groundcover', label: 'Ground cover' },
  { value: 'maple', label: 'Maple' },
  { value: 'olive', label: 'Olive tree' },
  { value: 'birch', label: 'Birch' },
  { value: 'cherry', label: 'Flowering cherry' },
  { value: 'cypress', label: 'Cypress' },
];

/** Beds planted with one group: which plants, how far apart and how close to the edge, m. */
const GROUPS: Record<Exclude<BedPlanting, 'mixed' | Tree>, { kinds: PlantKind[]; spacing: number; margin: number }> = {
  lavender: { kinds: ['lavender'], spacing: 0.36, margin: 0.2 },
  grasses: { kinds: ['grass'], spacing: 0.5, margin: 0.25 },
  flowers: { kinds: ['daisy', 'echinacea'], spacing: 0.27, margin: 0.17 },
  shrubs: { kinds: ['laurel', 'laurel', 'photinia'], spacing: 0.95, margin: 0.4 },
  box: { kinds: ['box'], spacing: 0.66, margin: 0.32 },
  groundcover: { kinds: ['cover'], spacing: 0.24, margin: 0.14 },
};
const TREE_SPACING: Record<Tree, number> = { maple: 3.2, olive: 2.6, birch: 2.4, cherry: 3, cypress: 1.3 };

const DRIFTS: PlantKind[] = ['lavender', 'grass', 'daisy', 'echinacea'];
const isTree = (p: BedPlanting): p is Tree => (TREES as readonly string[]).includes(p);

export function planBed(zone: Pick<SiteZone, 'boundary' | 'planting'>): Plant[] {
  const poly = orient(zone.boundary);
  if (poly.length < 3) return [];
  // seeded by shape, not id, so copies and re-applied presets keep their planting
  const r = seeded(poly.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '));
  const plants: Plant[] = [];
  const put = (kind: PlantKind, p: Vec2, scale: number, radius: number) =>
    plants.push({ kind, x: p.x, y: p.y, turn: r() * Math.PI * 2, scale, r: radius });
  const b = boundsOf(poly);
  const planting = zone.planting ?? 'mixed';

  if (isTree(planting) || (planting === 'mixed' && isTreePit(zone))) {
    const centre = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 });
    const species = isTree(planting) ? planting : r() < 0.6 ? 'maple' : 'olive';
    const spots = isTreePit(zone) ? [centre] : scatter(poly, TREE_SPACING[species], 0.35, r);
    for (const p of spots.length ? spots : [centre]) put(species, p, between(r, 0.92, 1.1), 0.28);
    for (const p of scatter(poly, 0.34, 0.17, r, plants)) put(r() < 0.45 ? 'lavender' : 'cover', p, between(r, 0.75, 1), 0);
    return plants;
  }
  if (planting !== 'mixed') {
    const { kinds, spacing, margin } = GROUPS[planting];
    for (const p of scatter(poly, spacing, margin, r)) put(pick(r, kinds), p, between(r, 0.8, 1.1), spacing * 0.45);
    if (planting !== 'groundcover') for (const p of scatter(poly, 0.3, 0.12, r, plants)) put('cover', p, between(r, 0.6, 0.9), 0);
    return plants;
  }

  const narrow = Math.min(b.maxX - b.minX, b.maxY - b.minY) < 1;
  // backbone: shrubs, box balls and now and then a small tree
  if (!narrow) {
    for (const p of scatter(poly, 4.2, 0.7, r)) if (r() < 0.6) put('olive', p, between(r, 0.85, 1.05), 0.4);
    for (const p of scatter(poly, 1.25, 0.5, r, plants)) if (r() < 0.72) put(pick(r, ['laurel', 'laurel', 'photinia']), p, between(r, 0.75, 1.05), 0.5);
  }
  for (const p of scatter(poly, 0.95, 0.34, r, plants)) if (r() < (narrow ? 0.5 : 0.6)) put('box', p, between(r, 0.65, 1.1), 0.36);
  // perennials in drifts: neighbours mostly share a kind
  const phase = r() * 10;
  for (const p of scatter(poly, 0.38, 0.18, r, plants)) {
    const wave = Math.sin(p.x * 1.1 + phase) + Math.sin(p.y * 1.3 + phase * 2) + between(r, -0.25, 0.25);
    const kind = DRIFTS[Math.min(DRIFTS.length - 1, Math.max(0, Math.floor(((wave + 2) / 4) * DRIFTS.length)))];
    put(kind, p, between(r, 0.8, 1.15), 0.1);
  }
  for (const p of scatter(poly, 0.3, 0.12, r, plants)) if (r() < 0.55) put('cover', p, between(r, 0.7, 1.05), 0);
  return plants;
}

const pick = (r: Random, kinds: PlantKind[]): PlantKind => kinds[Math.floor(r() * kinds.length)];

import type { FenceRun, SiteZone, SiteZoneKind } from '../types/model';

/** Fixed heights and starting values for outdoor elements. */

/** World height of the lawn. Just below the indoor floor so thresholds and paving can sit on top. */
export const GROUND_Y = -0.05;

type ZoneDefaults = Pick<SiteZone, 'name' | 'height' | 'materialId'> & {
  /** What `height` means for this kind; unset when it has none. */
  heightLabel?: string;
  materialLabel: string;
};

export const ZONE_DEFAULTS: Record<SiteZoneKind, ZoneDefaults> = {
  lawn: { name: 'Lawn', height: 0.01, materialId: 'mat.ground.grass', materialLabel: 'Surface' },
  patio: { name: 'Patio', height: 0.05, materialId: 'mat.tile.slate', heightLabel: 'Height', materialLabel: 'Paving' },
  deck: { name: 'Deck', height: 0.05, materialId: 'mat.wood.deck', heightLabel: 'Height', materialLabel: 'Boards' },
  path: { name: 'Path', height: 0.03, materialId: 'mat.paving.concrete', heightLabel: 'Height', materialLabel: 'Paving' },
  driveway: { name: 'Driveway', height: 0.03, materialId: 'mat.ground.asphalt', heightLabel: 'Height', materialLabel: 'Surface' },
  bed: { name: 'Planting bed', height: 0.1, materialId: 'mat.stone.concrete', heightLabel: 'Edge height', materialLabel: 'Edging' },
  gravel: { name: 'Gravel', height: 0.02, materialId: 'mat.ground.gravel', materialLabel: 'Gravel' },
  pool: { name: 'Pool', height: 1.4, materialId: 'mat.tile.white', heightLabel: 'Depth', materialLabel: 'Tiles' },
  pitch: { name: 'Pitch', height: 0.01, materialId: 'mat.ground.grass', materialLabel: 'Surface' },
  court: { name: 'Court', height: 0.02, materialId: 'mat.ground.asphalt', materialLabel: 'Surface' },
  road: { name: 'Road', height: 0.02, materialId: 'mat.ground.asphalt', materialLabel: 'Surface' },
};

export const ZONE_KINDS = Object.keys(ZONE_DEFAULTS) as SiteZoneKind[];

export const FENCE_DEFAULTS: Record<FenceRun['style'], { label: string; height: number; materialId: string }> = {
  slat: { label: 'Slats', height: 1.7, materialId: 'mat.wood.oakveneer' },
  picket: { label: 'Picket', height: 1.0, materialId: 'mat.paint.white' },
  hedge: { label: 'Hedge', height: 1.5, materialId: 'mat.plant.green' },
  wall: { label: 'Wall', height: 1.2, materialId: 'mat.plaster.stucco' },
};

export const FENCE_STYLES = Object.keys(FENCE_DEFAULTS) as FenceRun['style'][];

/** Paving that forms a grass-free surface; lawns are the only zones blades grow on. */
export const isLawn = (zone: SiteZone): boolean => zone.kind === 'lawn';

/** Height of a zone's surface above the lawn, as Zones3D draws it. Pools: their floor. */
export function zoneLift({ kind, height }: Pick<SiteZone, 'kind' | 'height'>): number {
  if (kind === 'pool') return -Math.max(0.3, height);
  if (kind === 'lawn') return 0.01;
  if (kind === 'gravel') return 0.015;
  if (kind === 'deck') return Math.max(0.04, height);
  return Math.max(0.01, height) - (kind === 'pitch' || kind === 'court' || kind === 'bed' ? 0 : 0.004);
}

import type { MaterialDef } from '../../types/model';
import type { Random } from '../geometry/random';

/** Knows how the bundled wood scans are laid out, so each board gets a plausible piece of them. */

const PLANKS = 12; // planks side by side in the decking scan

export const isDecking = (def?: MaterialDef): boolean => def?.pbr?.textureSet === 'wood_floor_deck';

/** Veneer scans have their grain up the picture, plank scans across it. */
export const grainRunsUp = (def?: MaterialDef): boolean => !!def?.pbr?.textureSet?.includes('veneer');

/** Random texture offset for board number `i`; decking lands on a whole plank instead of a seam. */
export function boardOffset(def: MaterialDef | undefined, i: number, r: Random): { u: number; v: number } {
  const tile = def?.pbr?.tileSize ?? 1;
  return { u: r() * tile, v: isDecking(def) ? ((i * 5) % PLANKS) * (tile / PLANKS) + 0.012 : r() * tile };
}

/** The decking scan is heavily stained; its relief over the material's own colour reads as oiled timber. */
export const outdoorTimber = (def?: MaterialDef): MaterialDef | undefined =>
  isDecking(def) ? { ...def!, id: `${def!.id}.outdoor`, pbr: { ...def!.pbr!, tint: true, baseColor: '#9b7752', roughness: 0.85 } } : def;

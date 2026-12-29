import type { MaterialDef } from '../../types/model';

/** Outdoor timber: which scan boards are cut from, and the natural difference between one board and the next. */

const DECK_COLOR = '#927558';

/**
 * The decking scan shows a whole floor with stained planks. Deck and fence boards are modelled one by one,
 * so they get clean grain in a weathered hardwood colour instead.
 */
export function outdoorTimber(def?: MaterialDef): MaterialDef | undefined {
  if (def?.pbr?.textureSet !== 'wood_floor_deck') return def;
  return { ...def, id: `${def.id}.outdoor`, flatColor: DECK_COLOR, pbr: { ...def.pbr, textureSet: 'oak_veneer_01', textureRotation: 90, tileSize: 1.2, tint: true, baseColor: DECK_COLOR, roughness: 0.8 } };
}

const TONES = [0.84, 0.97, 1.1];

/** Slightly lighter and darker versions of a wood, to deal out over the boards. Paint stays even. */
export function boardTones(def?: MaterialDef): (MaterialDef | undefined)[] {
  const pbr = def?.pbr;
  if (!pbr?.tint || def?.category !== 'wood') return [def];
  return TONES.map((k) => ({ ...def, pbr: { ...pbr, baseColor: shade(pbr.baseColor, k) } }));
}

/** '#rrggbb' made lighter or darker. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.min(255, Math.round(c * k)).toString(16).padStart(2, '0')).join('')}`;
}

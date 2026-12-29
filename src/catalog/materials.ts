import type { MaterialDef } from '../types/model';

/** Scans whose boards run up the image. Turned, so grain follows U for every wood (see metricBoxUV's `grain`). */
const GRAIN_ALONG_V = new Set(['wood_floor', 'oak_veneer_01', 'walnut_veneer']);

/**
 * Built-in material palette. Stable string ids (not UUID) so they're shared across projects
 * and survive export/import. User-created materials use UUIDs (added in M5).
 */
export const BUILTIN_MATERIALS: MaterialDef[] = [
  // paint: tinted over a real plaster relief so walls never read as flat colour
  paint('mat.paint.white', 'White Paint', '#f3f1ec'),
  paint('mat.paint.warmwhite', 'Warm White', '#ece3d4'),
  paint('mat.paint.gray', 'Cool Gray', '#b9bfc4'),
  paint('mat.paint.sage', 'Sage Green', '#94a58a'),
  paint('mat.paint.navy', 'Navy', '#2c3e57'),
  paint('mat.paint.terracotta', 'Terracotta', '#b8664c'),
  paint('mat.paint.charcoal', 'Charcoal Paint', '#3a3c3f'),
  // wood floors
  tex('mat.wood.oak', 'Oak Planks', 'wood', 'laminate_floor_02', 2.0, '#c8a06a', 0.6),
  tex('mat.wood.herringbone', 'Herringbone Parquet', 'wood', 'herringbone_parquet', 1.6, '#a8794c', 0.55),
  tex('mat.wood.rustic', 'Rustic Boards', 'wood', 'wood_floor', 2.0, '#8b623c', 0.65),
  // wood veneers (furniture, doors, joinery)
  tex('mat.wood.oakveneer', 'Oak Veneer', 'wood', 'oak_veneer_01', 1.2, '#c3a078', 0.55),
  tex('mat.wood.walnut', 'Walnut', 'wood', 'walnut_veneer', 1.2, '#5b3a29', 0.5),
  tex('mat.wood.maple', 'Maple', 'wood', 'white_maple_veneer', 1.2, '#d9b486', 0.5),
  tex('mat.wood.black', 'Black Oak', 'wood', 'black_oak_veneer', 1.2, '#2b2623', 0.5),
  tex('mat.wood.deck', 'Timber Decking', 'wood', 'wood_floor_deck', 2.0, '#8a6b4d', 0.8),
  // tile and stone
  tex('mat.tile.white', 'White Metro Tile', 'tile', 'long_white_tiles', 1.2, '#eceae6', 0.25),
  tex('mat.tile.square', 'Square Wall Tile', 'tile', 'square_tiled_wall', 1.2, '#d9d6cf', 0.3),
  tex('mat.tile.slate', 'Large Grey Tile', 'tile', 'large_grey_tiles', 2.4, '#54595f', 0.4),
  tex('mat.tile.terrazzo', 'Terrazzo', 'tile', 'terrazzo_tiles', 1.6, '#cfc9bf', 0.35),
  tex('mat.tile.marble', 'Marble Tile', 'tile', 'marble_tiles', 1.6, '#dcd8d0', 0.25),
  tex('mat.stone.marble', 'Marble', 'stone', 'marble_01', 1.8, '#e8e6e1', 0.18),
  tex('mat.stone.granite', 'Granite', 'stone', 'granite_tile', 1.2, '#6f6b67', 0.3),
  tex('mat.stone.concrete', 'Polished Concrete', 'stone', 'concrete_floor_02', 2.5, '#b5b5b0', 0.6),
  tex('mat.stone.microcement', 'Microcement', 'stone', 'brushed_concrete', 2.5, '#a7a39c', 0.65),
  tex('mat.stone.slate', 'Slate', 'stone', 'slate_floor', 2.0, '#4b4f52', 0.55),
  // facades
  tex('mat.plaster.stucco', 'White Stucco', 'stone', 'white_stucco', 2.0, '#e6e2da', 0.9),
  tex('mat.plaster.clay', 'Clay Plaster', 'stone', 'clay_plaster', 2.0, '#c2a88b', 0.9),
  tex('mat.brick.red', 'Red Brick', 'stone', 'red_brick', 2.0, '#9a5842', 0.85),
  tex('mat.brick.white', 'White Brick', 'stone', 'white_bricks', 2.0, '#d8d4cc', 0.8),
  tex('mat.stone.stacked', 'Stacked Stone', 'stone', 'stacked_stone_wall', 2.0, '#8d8273', 0.9),
  // ground and paving
  tex('mat.ground.grass', 'Lawn', 'plant', 'leafy_grass', 2.5, '#5d7a3c', 0.95),
  tex('mat.ground.gravel', 'Gravel', 'stone', 'gravel_floor_02', 2.0, '#9a948b', 0.95),
  tex('mat.ground.asphalt', 'Asphalt', 'stone', 'asphalt_02', 3.0, '#4c4c4d', 0.9),
  tex('mat.paving.concrete', 'Concrete Pavers', 'stone', 'concrete_pavers', 2.0, '#a7a49d', 0.8),
  tex('mat.paving.patterned', 'Patterned Paving', 'stone', 'patterned_paving', 2.0, '#98897a', 0.8),
  // roofing
  tex('mat.roof.clay', 'Clay Roof Tiles', 'stone', 'clay_roof_tiles', 2.0, '#a2583d', 0.8),
  tex('mat.roof.grey', 'Grey Roof Tiles', 'stone', 'grey_roof_tiles', 2.0, '#55585c', 0.75),
  // upholstery: photo weave, tinted
  fabric('mat.fabric.gray', 'Gray Linen', 'rough_linen', '#8b8f94'),
  fabric('mat.fabric.blue', 'Blue Wool', 'poly_wool_herringbone', '#4a6f98'),
  fabric('mat.fabric.cream', 'Cream Bouclé', 'wool_boucle', '#ece4d4'),
  fabric('mat.fabric.charcoal', 'Charcoal Linen', 'rough_linen', '#45484d'),
  fabric('mat.fabric.velvet', 'Emerald Velvet', 'velour_velvet', '#2f6b55'),
  fabric('mat.fabric.teddy', 'Teddy Fleece', 'curly_teddy_natural', '#e0d3bd'),
  tex('mat.leather.brown', 'Brown Leather', 'fabric', 'brown_leather', 0.6, '#6b4128', 0.5),
  tex('mat.leather.white', 'White Leather', 'fabric', 'leather_white', 0.6, '#e6e1d8', 0.45),
  // metal
  m('mat.metal.steel', 'Brushed Steel', 'metal', '#b4b8bc', 0.32, 1),
  m('mat.metal.black', 'Matte Black Metal', 'metal', '#1f2123', 0.5, 0.7),
  m('mat.metal.brass', 'Brass', 'metal', '#c29a56', 0.28, 1),
  m('mat.metal.chrome', 'Chrome', 'metal', '#e6e8ea', 0.06, 1),
  m('mat.metal.copper', 'Copper', 'metal', '#c0754f', 0.3, 1),
  // ceramic, lacquer, plastic
  gloss('mat.ceramic.white', 'White Ceramic', '#f4f3f0', 0.12),
  gloss('mat.lacquer.white', 'White Lacquer', '#efeeea', 0.3),
  gloss('mat.lacquer.green', 'Forest Lacquer', '#3d5245', 0.35),
  gloss('mat.lacquer.black', 'Black Gloss', '#121314', 0.15),
  // glass and water
  glass('mat.glass.clear', 'Clear Glass', '#ffffff', 0.18),
  glass('mat.glass.smoked', 'Smoked Glass', '#4c4a48', 0.45),
  glass('mat.water.pool', 'Pool Water', '#5fb7c4', 0.6),
  // plant
  m('mat.plant.green', 'Foliage', 'plant', '#4b7f52', 0.8, 0),
];

function m(
  id: string,
  name: string,
  category: MaterialDef['category'],
  color: string,
  roughness: number,
  metalness: number,
): MaterialDef {
  return { id, name, kind: 'pbr', category, flatColor: color, pbr: { baseColor: color, roughness, metalness } };
}

/** Photo texture shown in its own colours. `tile` = metres covered by one repeat. */
function tex(
  id: string,
  name: string,
  category: MaterialDef['category'],
  textureSet: string,
  tile: number,
  color: string,
  roughness: number,
): MaterialDef {
  const d = m(id, name, category, color, roughness, 0);
  d.pbr = { ...d.pbr!, textureSet, tileSize: tile, normalScale: 1 };
  if (GRAIN_ALONG_V.has(textureSet)) d.pbr.textureRotation = 90;
  return d;
}

/** Wall paint: chosen colour, plaster relief from the photo set. */
function paint(id: string, name: string, color: string): MaterialDef {
  const d = tex(id, name, 'paint', 'painted_plaster_wall', 2.0, color, 0.85);
  d.pbr = { ...d.pbr!, tint: true, normalScale: 0.35 };
  return d;
}

function fabric(id: string, name: string, textureSet: string, color: string): MaterialDef {
  const d = tex(id, name, 'fabric', textureSet, 0.5, color, 0.95);
  d.pbr = { ...d.pbr!, tint: true, sheen: 0.4 };
  return d;
}

function gloss(id: string, name: string, color: string, roughness: number): MaterialDef {
  const d = m(id, name, 'other', color, roughness, 0);
  d.pbr = { ...d.pbr!, clearcoat: 0.6 };
  return d;
}

function glass(id: string, name: string, color: string, opacity: number): MaterialDef {
  const d = m(id, name, 'glass', color, 0.03, 0);
  d.pbr = { ...d.pbr!, transmission: 1 };
  return { ...d, transparent: true, opacity };
}

export const DEFAULT_WALL_MATERIAL_ID = 'mat.paint.white';
export const DEFAULT_FLOOR_MATERIAL_ID = 'mat.wood.oak';
export const DEFAULT_CEILING_MATERIAL_ID = 'mat.paint.white';

const BUILTIN_BY_ID = new Map(BUILTIN_MATERIALS.map((mat) => [mat.id, mat]));

/** Look up a material by id from a project's materials, falling back to built-ins. */
export function findMaterial(materials: MaterialDef[], id: string | undefined): MaterialDef | undefined {
  if (!id) return undefined;
  return materials.find((mat) => mat.id === id) ?? BUILTIN_BY_ID.get(id);
}

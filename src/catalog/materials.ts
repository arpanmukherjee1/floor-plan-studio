import type { MaterialDef } from '../types/model';

/** Ceiling finish of a room that has none: you look up at the structure and the underside of the roof. */
export const OPEN_CEILING_ID = 'mat.fixed.open';

/** Scans whose boards run up the image. Turned, so grain follows U for every wood (see metricBoxUV's `grain`). */
const GRAIN_ALONG_V = new Set(['wood_floor', 'oak_veneer_01', 'walnut_veneer']);

/**
 * Built-in material palette. Stable string ids (not UUID) so they're shared across projects
 * and survive export/import. User-created materials use UUIDs.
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
  veneer('mat.wood.oakveneer', 'Oak Veneer', 'oak_veneer_01', '#b8976f', 90),
  veneer('mat.wood.walnut', 'Walnut', 'walnut_veneer', '#6d4830', 90),
  veneer('mat.wood.maple', 'Maple', 'white_maple_veneer', '#d8bd95'),
  veneer('mat.wood.black', 'Black Oak', 'black_oak_veneer', '#2e2a27'),
  tinted('mat.wood.deck', 'Timber Decking', 'wood', 'wood_floor_deck', 2.0, '#8a6344', 0.8),
  // tile and stone
  tex('mat.tile.white', 'White Metro Tile', 'tile', 'metro_white', 1.2, '#eceae6', 0.2),
  tinted('mat.tile.sage', 'Sage Metro Tile', 'tile', 'metro_white', 1.2, '#8b9f8c', 0.2),
  tex('mat.tile.square', 'White Square Tile', 'tile', 'square_white', 1.0, '#e6e4df', 0.2),
  tex('mat.tile.slate', 'Large Grey Tile', 'tile', 'large_grey_tiles', 2.4, '#54595f', 0.4),
  tex('mat.tile.terrazzo', 'Terrazzo', 'tile', 'terrazzo_white', 0.8, '#cfc9bf', 0.35),
  tex('mat.tile.marble', 'Marble Tile', 'tile', 'marble_tile_white', 1.2, '#dcdcda', 0.2),
  tex('mat.tile.mosaic', 'Stone Mosaic', 'tile', 'marble_tiles', 1.0, '#a59b8b', 0.5),
  tex('mat.tile.terracotta', 'Terracotta Tile', 'tile', 'terrazzo_tiles', 1.6, '#8c6450', 0.6),
  tex('mat.stone.marble', 'White Marble', 'stone', 'marble_white', 1.8, '#e6e6e4', 0.18),
  tinted('mat.stone.granite', 'Dark Granite', 'stone', 'terrazzo_white', 0.5, '#3a3a3b', 0.25),
  tex('mat.stone.concrete', 'Polished Concrete', 'stone', 'concrete_smooth', 2.5, '#aeada9', 0.5),
  tinted('mat.stone.microcement', 'Microcement', 'stone', 'brushed_concrete', 2.5, '#a7a39c', 0.65),
  tinted('mat.stone.slate', 'Slate', 'stone', 'slate_floor', 2.0, '#4b4f52', 0.55),
  // facades
  tex('mat.plaster.stucco', 'White Stucco', 'stone', 'white_stucco', 2.0, '#e6e2da', 0.9),
  tinted('mat.plaster.clay', 'Clay Plaster', 'stone', 'clay_plaster', 2.0, '#c2a88b', 0.9),
  tex('mat.brick.red', 'Red Brick', 'stone', 'red_brick', 2.0, '#9a5842', 0.85),
  tinted('mat.brick.white', 'White Brick', 'stone', 'red_brick', 2.0, '#ece7dc', 0.85),
  tex('mat.stone.stacked', 'Stacked Stone', 'stone', 'stacked_stone_wall', 2.0, '#8d8273', 0.9),
  // ground and paving
  tex('mat.ground.grass', 'Lawn', 'plant', 'leafy_grass', 2.5, '#5d7a3c', 0.95),
  tex('mat.ground.gravel', 'Gravel', 'stone', 'gravel_floor_02', 2.0, '#9a948b', 0.95),
  tex('mat.ground.asphalt', 'Asphalt', 'stone', 'asphalt_02', 3.0, '#4c4c4d', 0.9),
  tex('mat.paving.concrete', 'Concrete Pavers', 'stone', 'concrete_pavers', 2.0, '#a7a49d', 0.8),
  tex('mat.paving.patterned', 'Patterned Paving', 'stone', 'patterned_paving', 2.0, '#98897a', 0.8),
  tex('mat.paving.limestone', 'Limestone Paving', 'stone', 'marble_01', 2.4, '#b39b76', 0.7),
  // roofing
  tex('mat.roof.clay', 'Clay Roof Tiles', 'stone', 'clay_roof_tiles', 2.0, '#a2583d', 0.8),
  tex('mat.roof.grey', 'Grey Roof Tiles', 'stone', 'grey_roof_tiles', 2.0, '#55585c', 0.75),
  // upholstery: photo weave, tinted
  fabric('mat.fabric.gray', 'Gray Linen', 'rough_linen', '#8b8f94'),
  fabric('mat.fabric.blue', 'Blue Wool', 'poly_wool_herringbone', '#3f5f82'),
  fabric('mat.fabric.cream', 'Cream Bouclé', 'curly_teddy_natural', '#dfd5c3', 0.4),
  fabric('mat.fabric.charcoal', 'Charcoal Linen', 'rough_linen', '#45484d'),
  fabric('mat.fabric.velvet', 'Emerald Velvet', 'velour_velvet', '#2f6b55'),
  fabric('mat.fabric.teddy', 'Teddy Fleece', 'curly_teddy_natural', '#c9b08c', 0.6),
  fabric('mat.fabric.white', 'White Cotton', 'rough_linen', '#f1efea'),
  fabric('mat.fabric.sand', 'Sand Linen', 'rough_linen', '#cdbb9f'),
  fabric('mat.fabric.rust', 'Rust Velvet', 'velour_velvet', '#8c4a34'),
  fabric('mat.fabric.check', 'Wool Check', 'wool_boucle', '#b9b0a2', 0.35),
  fabric('mat.fabric.olive', 'Olive Velvet', 'velour_velvet', '#6d6b45'),
  tex('mat.leather.brown', 'Brown Leather', 'fabric', 'brown_leather', 0.6, '#6b4128', 0.5),
  tex('mat.leather.white', 'White Leather', 'fabric', 'leather_white', 0.6, '#e6e1d8', 0.45),
  // metal
  m('mat.metal.steel', 'Brushed Steel', 'metal', '#c6c9cb', 0.36, 0.9),
  m('mat.metal.black', 'Matte Black Metal', 'metal', '#2b2d2f', 0.55, 0.45),
  m('mat.metal.brass', 'Brass', 'metal', '#cfa965', 0.28, 0.95),
  m('mat.metal.chrome', 'Chrome', 'metal', '#e6e8ea', 0.06, 1),
  m('mat.metal.copper', 'Copper', 'metal', '#c0754f', 0.3, 1),
  // building: sheet metal, structural steel, floors of halls and sports grounds
  sheet('mat.sheet.grey', 'Sheet Cladding, Light Grey', '#c3c8ca'),
  sheet('mat.sheet.white', 'Sheet Cladding, White', '#e4e6e5'),
  sheet('mat.sheet.anthracite', 'Sheet Cladding, Anthracite', '#474d52'),
  sheet('mat.sheet.blue', 'Sheet Cladding, Blue', '#41668c'),
  sheet('mat.sheet.green', 'Sheet Cladding, Green', '#4d6350'),
  sheet('mat.sheet.red', 'Sheet Cladding, Barn Red', '#8a3b30'),
  m('mat.steel.galvanised', 'Galvanised Steel', 'metal', '#a9afb2', 0.5, 0.55),
  m('mat.steel.grey', 'Painted Steel, Grey', 'metal', '#878f94', 0.55, 0.1),
  m('mat.steel.white', 'Painted Steel, White', 'metal', '#dcdedd', 0.5, 0.05),
  m('mat.steel.red', 'Painted Steel, Red Primer', 'metal', '#7f3d32', 0.6, 0.05),
  m('mat.steel.blue', 'Painted Steel, Blue', 'metal', '#2f5d92', 0.5, 0.05),
  m('mat.steel.orange', 'Painted Steel, Orange', 'metal', '#d1682a', 0.5, 0.05),
  m('mat.steel.signalred', 'Painted Steel, Signal Red', 'metal', '#b3262a', 0.5, 0.05),
  m('mat.steel.green', 'Painted Steel, Green', 'metal', '#2f5a41', 0.5, 0.05),
  m('mat.steel.anthracite', 'Painted Steel, Anthracite', 'metal', '#3a3f43', 0.5, 0.1),
  m('mat.steel.yellow', 'Painted Steel, Yellow', 'metal', '#dfb021', 0.5, 0.05),
  tinted('mat.concrete.floor', 'Power-Floated Concrete', 'stone', 'concrete_smooth', 5, '#a3a4a1', 0.5),
  tinted('mat.concrete.cast', 'Cast Concrete', 'stone', 'brushed_concrete', 2.5, '#aeaca6', 0.9),
  tinted('mat.sport.track', 'Running Track, Red', 'other', 'gravel_floor_02', 0.8, '#a3482f', 0.95),
  tinted('mat.sport.blue', 'Sports Court, Blue', 'other', 'brushed_concrete', 3, '#2f6294', 0.85),
  tinted('mat.sport.green', 'Sports Court, Green', 'other', 'brushed_concrete', 3, '#44765a', 0.85),
  tinted('mat.sport.turfblue', 'Hockey Turf, Blue', 'plant', 'gravel_floor_02', 0.5, '#2c5fa0', 1),
  tinted('mat.ground.straw', 'Straw', 'plant', 'leafy_grass', 0.7, '#c4a55f', 1),
  tinted('mat.ground.soil', 'Tilled Soil', 'stone', 'gravel_floor_02', 1.2, '#5b4634', 1),
  // ceramic, lacquer, plastic
  gloss('mat.ceramic.white', 'White Ceramic', '#f4f3f0', 0.12),
  gloss('mat.lacquer.white', 'White Lacquer', '#efeeea', 0.3),
  gloss('mat.lacquer.green', 'Forest Lacquer', '#3d5245', 0.35),
  gloss('mat.lacquer.black', 'Black Gloss', '#121314', 0.15),
  // glass and water
  glass('mat.glass.clear', 'Clear Glass', '#ffffff', 0.18),
  glass('mat.glass.smoked', 'Smoked Glass', '#4c4a48', 0.45),
  glass('mat.water.pool', 'Pool Water', '#5fb7c4', 0.6, 0.9),
  // plant
  m('mat.plant.green', 'Foliage', 'plant', '#4b7f52', 0.8, 0),
  m('mat.plant.eucalyptus', 'Eucalyptus', 'plant', '#6f8571', 0.75, 0),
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
  d.pbr = { ...d.pbr!, tint: true, normalScale: 0.6 };
  return d;
}

/** Photo texture recoloured: its light and dark, our hue. */
function tinted(
  id: string,
  name: string,
  category: MaterialDef['category'],
  textureSet: string,
  tile: number,
  color: string,
  roughness: number,
): MaterialDef {
  const d = tex(id, name, category, textureSet, tile, color, roughness);
  d.pbr = { ...d.pbr!, tint: true };
  return d;
}

/** Furniture veneer. `rotation` turns scans whose grain runs along V, so grain always follows U. */
function veneer(id: string, name: string, textureSet: string, color: string, rotation = 0): MaterialDef {
  const d = tinted(id, name, 'wood', textureSet, 1.2, color, 0.5);
  d.pbr = { ...d.pbr!, textureRotation: rotation };
  return d;
}

function fabric(id: string, name: string, textureSet: string, color: string, tile = 0.8): MaterialDef {
  const d = tinted(id, name, 'fabric', textureSet, tile, color, 0.95);
  d.pbr = { ...d.pbr!, sheen: 0.3, normalScale: textureSet === 'curly_teddy_natural' ? 1.2 : 2.5 };
  return d;
}

function gloss(id: string, name: string, color: string, roughness: number): MaterialDef {
  const d = m(id, name, 'other', color, roughness, 0);
  d.pbr = { ...d.pbr!, clearcoat: 0.6 };
  return d;
}

/** Trapezoidal metal sheet. Its ribs are drawn in code (render3d/materials/ribbedSheet.ts) and run along V: up walls and roofs. */
function sheet(id: string, name: string, color: string): MaterialDef {
  const d = tinted(id, name, 'metal', 'proc.ribs', 1, color, 0.42);
  d.pbr = { ...d.pbr!, metalness: 0.15 };
  return d;
}

/** Surface that gives off light itself. */
function glow(id: string, name: string, color: string, intensity: number): MaterialDef {
  const d = m(id, name, 'other', color, 0.6, 0);
  d.pbr = { ...d.pbr!, emissive: color, emissiveIntensity: intensity };
  return d;
}

/** Cloth with a lamp behind it: the weave shows in the light. */
function litShade(id: string, name: string, color: string, intensity: number): MaterialDef {
  const d = fabric(id, name, 'rough_linen', color, 0.5);
  d.pbr = { ...d.pbr!, emissive: color, emissiveIntensity: intensity };
  return d;
}

function glass(id: string, name: string, color: string, opacity: number, transmission = 1): MaterialDef {
  const d = m(id, name, 'glass', color, 0.03, 0);
  d.pbr = { ...d.pbr!, transmission };
  return { ...d, transparent: true, opacity };
}

/**
 * Finishes for parts nobody recolours (bulbs, screens, book pages). Builders name them directly;
 * they are left out of the palette the user picks from.
 */
const FIXED_MATERIALS: MaterialDef[] = [
  glow('mat.fixed.bulb', 'Bulb', '#ffd9a3', 4),
  glow('mat.fixed.shadeinner', 'Lit Shade Lining', '#ffd9a8', 0.7),
  litShade('mat.fixed.lampshade', 'Lit Linen Shade', '#ffdcb0', 0.35),
  glow('mat.fixed.opal', 'Lit Opal Glass', '#ffe9cb', 0.5),
  glow('mat.fixed.led', 'LED Strip', '#fff3df', 4),
  m('mat.fixed.mirror', 'Mirror', 'glass', '#f2f5f5', 0.015, 1),
  gloss('mat.fixed.screen', 'Screen', '#08090b', 0.08),
  gloss('mat.fixed.darkglass', 'Appliance Glass', '#0d0e10', 0.06),
  m('mat.fixed.rubber', 'Black Rubber', 'other', '#1a1b1c', 0.75, 0),
  m('mat.fixed.greyplastic', 'Grey Plastic', 'other', '#6f7276', 0.5, 0),
  glow('mat.fixed.rooflight', 'Rooflight', '#eef4fa', 1.5),
  glow('mat.fixed.highbay', 'High-bay LED', '#fff6ea', 5),
  m('mat.fixed.net', 'Netting', 'other', '#e9ebea', 0.9, 0),
  m('mat.fixed.cardboard', 'Cardboard', 'other', '#b08d63', 0.95, 0),
  gloss('mat.fixed.redlight', 'Tail Light', '#a3161a', 0.2),
  m(OPEN_CEILING_ID, 'Open to the roof', 'other', '#d9dbda', 0.9, 0),
  m('mat.fixed.lemon', 'Lemon', 'other', '#e3b92f', 0.5, 0),
  m('mat.fixed.paper', 'Paper', 'other', '#f2ecdf', 0.95, 0),
  m('mat.fixed.wax', 'Wax', 'other', '#f0e8d8', 0.5, 0),
  tinted('mat.fixed.soil', 'Soil', 'stone', 'gravel_floor_02', 0.6, '#3b2c21', 1),
  tex('mat.fixed.bark', 'Bark', 'wood', 'bark_brown_02', 0.6, '#5c4636', 0.95),
];

export const DEFAULT_WALL_MATERIAL_ID = 'mat.paint.white';
export const DEFAULT_FLOOR_MATERIAL_ID = 'mat.wood.oak';
export const DEFAULT_CEILING_MATERIAL_ID = 'mat.paint.white';

const BUILTIN_BY_ID = new Map([...BUILTIN_MATERIALS, ...FIXED_MATERIALS].map((mat) => [mat.id, mat]));

/** Look up a material by id from a project's materials, falling back to built-ins. */
export function findMaterial(materials: MaterialDef[], id: string | undefined): MaterialDef | undefined {
  if (!id) return undefined;
  return materials.find((mat) => mat.id === id) ?? BUILTIN_BY_ID.get(id);
}

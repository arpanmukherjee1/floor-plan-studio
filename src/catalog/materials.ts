import type { MaterialDef } from '../types/model';

/**
 * Built-in material palette. Stable string ids (not UUID) so they're shared across projects
 * and survive export/import. User-created materials use UUIDs (added in M5).
 */
export const BUILTIN_MATERIALS: MaterialDef[] = [
  // paint / walls
  m('mat.paint.white', 'White Paint', 'paint', '#f5f5f4', 0.9, 0),
  m('mat.paint.warmwhite', 'Warm White', 'paint', '#efe9df', 0.9, 0),
  m('mat.paint.gray', 'Cool Gray', 'paint', '#c2c7cc', 0.9, 0),
  m('mat.paint.sage', 'Sage Green', 'paint', '#9cae93', 0.9, 0),
  m('mat.paint.navy', 'Navy', 'paint', '#2c3e57', 0.85, 0),
  m('mat.paint.terracotta', 'Terracotta', 'paint', '#c06b4f', 0.9, 0),
  // wood / floors
  m('mat.wood.oak', 'Oak Floor', 'wood', '#c8a06a', 0.7, 0),
  m('mat.wood.walnut', 'Walnut', 'wood', '#5b3a29', 0.6, 0),
  m('mat.wood.maple', 'Maple', 'wood', '#d9b486', 0.65, 0),
  // tile / stone
  m('mat.tile.white', 'White Tile', 'tile', '#eceae6', 0.35, 0),
  m('mat.tile.slate', 'Slate Tile', 'tile', '#54595f', 0.5, 0),
  m('mat.stone.marble', 'Marble', 'stone', '#e8e6e1', 0.25, 0),
  m('mat.stone.concrete', 'Concrete', 'stone', '#b5b5b0', 0.8, 0),
  // fabric
  m('mat.fabric.gray', 'Gray Fabric', 'fabric', '#6b7280', 0.95, 0),
  m('mat.fabric.blue', 'Blue Fabric', 'fabric', '#3b6ea5', 0.95, 0),
  m('mat.fabric.cream', 'Cream Fabric', 'fabric', '#e3dccb', 0.95, 0),
  m('mat.fabric.charcoal', 'Charcoal', 'fabric', '#36393f', 0.95, 0),
  // metal
  m('mat.metal.steel', 'Brushed Steel', 'metal', '#9ca3af', 0.4, 0.9),
  m('mat.metal.black', 'Matte Black Metal', 'metal', '#2a2d31', 0.5, 0.8),
  m('mat.metal.brass', 'Brass', 'metal', '#b08d57', 0.35, 0.9),
  // glass
  glass('mat.glass.clear', 'Clear Glass', '#bcd6e6', 0.25),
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
  return {
    id,
    name,
    kind: 'pbr',
    category,
    flatColor: color,
    pbr: { baseColor: color, roughness, metalness },
  };
}

function glass(id: string, name: string, color: string, opacity: number): MaterialDef {
  return {
    id,
    name,
    kind: 'pbr',
    category: 'glass',
    flatColor: color,
    pbr: { baseColor: color, roughness: 0.05, metalness: 0 },
    transparent: true,
    opacity,
  };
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

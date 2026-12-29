import { BUILTIN_MATERIALS, DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { detectRooms } from '../geometry/rooms';
import { defaultSettings, defaultSite } from '../lib/factory';
import { newId } from '../lib/id';
import { buildPreset } from '../site/presets';
import { SCHEMA_VERSION, type Building, type Floor, type Id, type Opening, type PlacedItem, type Project, type Wall } from '../types/model';

/**
 * The furnished house behind "Open sample": open-plan living, kitchen, bedroom, bathroom, study and a garden.
 * Plan axes: x east, y south. The street and front door are south, the garden north.
 */

const OUTER = 0.25;
const INNER = 0.12;
const HEIGHT = 2.7;

/** Which way an item's front looks. */
const FACE = { south: 0, north: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 };

interface Options {
  /** Facing direction, or a rotation in radians. */
  face?: keyof typeof FACE | number;
  params?: PlacedItem['params'];
  finish?: Record<string, Id>;
}

function item(catalogItemId: string, x: number, z: number, { face = 'south', params, finish }: Options = {}): PlacedItem {
  const rotationY = typeof face === 'number' ? face : FACE[face];
  return {
    id: newId(),
    source: { kind: 'catalog', catalogItemId },
    transform: { position: { x, y: 0, z }, rotationY, scale: { x: 1, y: 1, z: 1 } },
    ...(params && { params }),
    ...(finish && { materialOverrides: finish }),
  };
}

const wall = (x1: number, y1: number, x2: number, y2: number, thickness: number): Wall => ({
  id: newId(), start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, height: HEIGHT,
});

const opening = (kind: Opening['kind'], host: Wall, offset: number, width: number, height: number, sillHeight = 0, more: Partial<Opening> = {}): Opening => ({
  id: newId(), kind, hostWallId: host.id, offset, width, height, sillHeight, ...more,
});

function buildShell(): Pick<Floor, 'walls' | 'openings' | 'rooms'> {
  const north = wall(0, 0, 12, 0, OUTER);
  const east = wall(12, 0, 12, 8, OUTER);
  const south = wall(12, 8, 0, 8, OUTER);
  const west = wall(0, 8, 0, 0, OUTER);
  const spine = wall(7.6, 0, 7.6, 8, INNER);
  const bedBath = wall(7.6, 4.2, 12, 4.2, INNER);
  const bathStudy = wall(7.6, 6.1, 12, 6.1, INNER);
  const walls = [north, east, south, west, spine, bedBath, bathStudy];

  const openings = [
    opening('door', north, 2.4, 3, 2.35, 0, { style: 'sliding' }),
    opening('window', north, 5.9, 1.6, 1.5, 0.75),
    opening('window', north, 9.8, 1.8, 1.5, 0.75),
    opening('window', east, 5.15, 0.8, 0.7, 1.5),
    opening('window', south, 2, 1.6, 1.35, 0.9),
    opening('door', south, 5.6, 0.95, 2.1),
    opening('window', south, 10.05, 1.4, 1.1, 1.1),
    opening('window', west, 3.9, 1.6, 1.35, 0.9),
    opening('door', spine, 3.55, 0.85, 2.1),
    opening('door', spine, 5.1, 0.75, 2.1, 0, { flipHinge: true }),
    opening('door', spine, 7.05, 0.8, 2.1),
  ];

  const names = [
    { at: { x: 3, y: 3 }, name: 'Living & kitchen', floorMaterialId: 'mat.wood.oak' },
    { at: { x: 10, y: 2 }, name: 'Bedroom', floorMaterialId: 'mat.wood.oak' },
    { at: { x: 10, y: 5 }, name: 'Bathroom', floorMaterialId: 'mat.tile.terrazzo' },
    { at: { x: 10, y: 7 }, name: 'Study', floorMaterialId: 'mat.wood.oak' },
  ];
  const rooms = detectRooms(walls).map(({ boundary, areaSqm }) => {
    const xs = boundary.map((p) => p.x);
    const ys = boundary.map((p) => p.y);
    const found = names.find(({ at }) => at.x > Math.min(...xs) && at.x < Math.max(...xs) && at.y > Math.min(...ys) && at.y < Math.max(...ys));
    return {
      id: newId(),
      name: found?.name ?? 'Room',
      boundary,
      areaSqm,
      floorMaterialId: found?.floorMaterialId ?? DEFAULT_FLOOR_MATERIAL_ID,
      ceilingMaterialId: DEFAULT_CEILING_MATERIAL_ID,
      auto: true,
    };
  });
  return { walls, openings, rooms };
}

const KITCHEN = { body: 'mat.lacquer.green', top: 'mat.stone.marble', handles: 'mat.metal.brass' };

function living(): PlacedItem[] {
  return [
    item('rug', 2.25, 2.1, { params: { width: 2.6, depth: 2.9 }, finish: { body: 'mat.fabric.cream' } }),
    item('sofa.3seat', 3.75, 2.1, { face: 'west', params: { width: 2.3 }, finish: { body: 'mat.fabric.sand', pillows: 'mat.fabric.olive' } }),
    item('throw.folded', 3.7, 2.75, { face: 'west', finish: { body: 'mat.fabric.rust' } }),
    item('coffee.table.nest', 2.25, 2.1, { face: 'west' }),
    item('books', 2.3, 2.3, { face: 0.3 }),
    item('armchair.lounge', 2.0, 4.15, { face: Math.PI + 0.3 }),
    item('tv.unit', 0.34, 2.1, { face: 'east' }),
    item('tv.wall', 0.16, 2.1, { face: 'east' }),
    item('plant.tall', 0.62, 0.62),
    item('plant.calathea', 0.5, 3.35),
    item('side.table.round', 3.85, 0.65),
    item('table.lamp', 3.85, 0.65),
    item('floor.lamp', 3.1, 4.3),
  ];
}

function dining(): PlacedItem[] {
  const chairs = [1.6, 2.6].flatMap((z) => [item('dining.chair', 5.2, z, { face: 'east' }), item('dining.chair', 6.6, z, { face: 'west' })]);
  return [
    item('dining.table', 5.9, 2.1, { face: 'east', params: { width: 1.9 } }),
    ...chairs,
    item('pendant.linear', 5.9, 2.1, { face: 'east' }),
    item('vase', 5.9, 1.95),
    item('bowl', 5.9, 2.55),
    item('art.ridges', 7.52, 1.7, { face: 'west' }),
  ];
}

function kitchen(): PlacedItem[] {
  const run = (id: string, x: number, more: Options = {}, z = 7.57) => item(id, x, z, { face: 'north', finish: KITCHEN, ...more });
  return [
    run('fridge', 0.5, { finish: undefined }, 7.52),
    run('cabinet', 1.15),
    run('kitchen.sink', 2.05),
    run('kitchen.hob', 2.95),
    run('cabinet', 3.55),
    run('kitchen.tall', 4.15),
    run('hood', 2.95, { finish: undefined }, 7.63),
    run('kitchen.wall', 3.55, { params: { width: 0.6 } }, 7.7),
    item('kitchen.island', 2.3, 5.75, { finish: KITCHEN }),
    ...[1.65, 2.3, 2.95].map((x) => item('bar.stool', x, 5.05)),
    ...[1.75, 2.85].map((x) => item('pendant.dome', x, 5.75, { finish: { body: 'mat.metal.brass' } })),
    item('bowl', 1.8, 5.75),
    item('plant.succulent', 3.55, 7.45),
    // hall
    item('console.table', 7.33, 6.05, { face: 'west' }),
    item('mirror.round', 7.52, 6.05, { face: 'west' }),
    item('candles', 7.35, 5.8),
    item('plant.ivy', 4.85, 7.45),
  ];
}

function bedroom(): PlacedItem[] {
  return [
    item('rug', 10.2, 2.1, { face: 'east', params: { width: 2.8, depth: 2.4 }, finish: { body: 'mat.fabric.gray' } }),
    item('bed.double', 10.84, 2.1, { face: 'west' }),
    ...[1.05, 3.15].flatMap((z) => [item('nightstand', 11.65, z, { face: 'west' }), item('table.lamp', 11.65, z)]),
    item('picture.landscape', 11.85, 2.1, { face: 'west' }),
    item('wardrobe', 9.7, 3.83, { face: 'north' }),
    item('dresser', 7.92, 1.6, { face: 'east' }),
    item('mirror.round', 7.68, 1.6, { face: 'east' }),
    item('vase.tall', 7.9, 1.25),
    item('curtains', 9.8, 0.24, { params: { width: 2.2 } }),
    item('pendant.light', 9.6, 2.1),
  ];
}

function bathAndStudy(): PlacedItem[] {
  return [
    item('bathtub', 11.48, 5.15, { face: 'west' }),
    item('toilet', 10.1, 4.62),
    item('sink', 9, 4.5),
    item('mirror.round', 9, 4.28),
    item('towel.rail', 9.9, 5.98, { face: 'north' }),
    item('downlight', 8.9, 5.1),
    item('downlight', 10.7, 5.1),

    item('desk', 10.05, 7.5, { face: 'north' }),
    item('office.chair', 10.05, 6.95),
    item('laptop', 10.05, 7.42, { face: 'north' }),
    item('desk.lamp', 10.6, 7.5, { face: 'north' }),
    item('bookshelf', 11.7, 6.7, { face: 'west' }),
    item('pendant.dome', 9.6, 7),
  ];
}

function garden(): PlacedItem[] {
  return [
    item('garden.sofa', 6.7, -1.1, { face: 'north' }),
    item('patio.chair', 5.3, -2, { face: 'east' }),
    item('patio.chair', 8.1, -2, { face: 'west' }),
    item('coffee.table', 6.7, -2.1),
    item('sun.lounger', 1.6, -2.3, { face: 'north' }),
    item('sun.lounger', 3.6, -2.3, { face: 'north' }),
    item('parasol', 2.6, -2.2),
    item('barbecue', 9.9, -0.8, { face: 'north' }),
    item('planter.square', 5.5, 8.5),
    item('planter.square', 7.3, 8.5),
  ];
}

/** A ready-made house with garden, used by the empty state and by `snap.mjs --project home`. */
export function createShowHome(): Project {
  const now = new Date().toISOString();
  const floor: Floor = {
    id: newId(),
    name: 'Ground Floor',
    index: 0,
    elevation: 0,
    height: HEIGHT,
    ...buildShell(),
    items: [...living(), ...dining(), ...kitchen(), ...bedroom(), ...bathAndStudy(), ...garden()],
    notes: [],
    visible: true,
  };
  const building: Building = { id: newId(), floors: [floor] };
  const outdoors = buildPreset('modern', building);
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name: 'Garden House',
    createdAt: now,
    updatedAt: now,
    building,
    uploadedAssets: [],
    materials: structuredClone(BUILTIN_MATERIALS),
    projectNotes: [],
    customObjects: [],
    site: {
      ...defaultSite(),
      ...outdoors.site,
      zones: outdoors.zones.map((z) => ({ ...z, id: newId() })),
      fences: outdoors.fences.map((f) => ({ ...f, id: newId() })),
    },
    settings: defaultSettings(),
  };
}

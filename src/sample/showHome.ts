import { BUILTIN_MATERIALS, DEFAULT_CEILING_MATERIAL_ID, DEFAULT_FLOOR_MATERIAL_ID } from '../catalog/materials';
import { detectRooms } from '../geometry/rooms';
import { defaultSettings, defaultSite } from '../lib/factory';
import { newId } from '../lib/id';
import { planServices } from '../services/generate';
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

const wall = (x1: number, y1: number, x2: number, y2: number, thickness: number, finish: Pick<Wall, 'leftMaterialId' | 'rightMaterialId'> = {}): Wall => ({
  id: newId(), start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, height: HEIGHT, ...finish,
});

const opening = (kind: Opening['kind'], host: Wall, offset: number, width: number, height: number, sillHeight = 0, more: Partial<Opening> = {}): Opening => ({
  id: newId(), kind, hostWallId: host.id, offset, width, height, sillHeight, ...more,
});

function buildShell(): Pick<Floor, 'walls' | 'openings' | 'rooms'> {
  const north = wall(0, 0, 12, 0, OUTER);
  const east = wall(12, 0, 12, 8, OUTER);
  const south = wall(12, 8, 0, 8, OUTER);
  const west = wall(0, 8, 0, 0, OUTER);
  const spine = wall(7.6, 0, 7.6, 8, INNER, { leftMaterialId: 'mat.paint.warmwhite' });
  const bedBath = wall(7.6, 4.2, 12, 4.2, INNER, { leftMaterialId: 'mat.tile.sage', rightMaterialId: 'mat.plaster.clay' });
  const bathStudy = wall(7.6, 6.1, 12, 6.1, INNER, { leftMaterialId: 'mat.paint.navy', rightMaterialId: 'mat.tile.white' });
  // left of a wall running east is south: tiles in the bathroom, colour behind the bed and in the study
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
    item('rug.lattice', 2.25, 2.1, { params: { width: 2.7, depth: 3 } }),
    item('sofa.3seat', 3.75, 2.1, { face: 'west', params: { width: 2.3 }, finish: { body: 'mat.fabric.sand', pillows: 'mat.fabric.olive' } }),
    item('throw.folded', 3.7, 2.72, { face: 'west', finish: { body: 'mat.fabric.rust' } }),
    item('coffee.table.nest', 2.25, 2.1, { face: 'west' }),
    item('books.coffee', 2.13, 1.8, { face: Math.PI / 2 + 0.25 }),
    item('candles', 2.42, 2.02),
    item('armchair.lounge', 2.0, 4.15, { face: Math.PI + 0.3 }),
    item('floor.lamp', 1.15, 4.75),
    // television wall
    item('wall.slats', 0.143, 2.1, { face: 'east', params: { width: 2.2 } }),
    item('tv.wall', 0.19, 2.1, { face: 'east' }),
    item('tv.unit', 0.37, 2.1, { face: 'east', params: { width: 1.9 } }),
    item('vase.tall', 0.36, 2.9),
    item('plant.calathea', 0.5, 3.5),
    item('plant.tall', 0.6, 5.35),
    item('side.table.round', 3.85, 0.68),
    item('table.lamp', 3.85, 0.68),
    item('curtains', 2.4, 0.24, { params: { width: 3.9, height: 2.6 } }),
  ];
}

function dining(): PlacedItem[] {
  const chairs = [1.6, 2.6].flatMap((z) => [item('dining.chair', 5.2, z, { face: 'east' }), item('dining.chair', 6.6, z, { face: 'west' })]);
  return [
    item('dining.table', 5.9, 2.1, { face: 'east', params: { width: 1.9 } }),
    ...chairs,
    item('pendant.linear', 5.9, 2.1, { face: 'east' }),
    item('vase.branches', 5.9, 1.85),
    item('bowl', 5.9, 2.55),
    item('art.ridges', 7.522, 1.9, { face: 'west', params: { width: 1.4, height: 0.95 } }),
    item('curtains', 5.9, 0.24, { params: { width: 2.4, height: 2.6 } }),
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
    run('splashback', 1.775, { finish: undefined, params: { width: 1.85, height: 0.19 } }, 7.867), // up to the window
    run('splashback', 3.275, { finish: undefined, params: { width: 1.15, height: 0.7 } }, 7.867),
    run('chef.corner', 3.52, { finish: undefined }, 7.74),
    item('plant.succulent', 1.1, 7.66),
    item('kitchen.island', 2.3, 5.75, { finish: KITCHEN }),
    ...[1.65, 2.3, 2.95].map((x) => item('bar.stool', x, 5.05)),
    ...[1.75, 2.85].map((x) => item('pendant.dome', x, 5.75, { finish: { body: 'mat.metal.brass' } })),
    item('bowl.lemons', 1.8, 5.75),
    // hall
    item('rug', 6.4, 6.5, { face: 'east', params: { width: 2.2, depth: 0.9 }, finish: { body: 'mat.fabric.charcoal' } }),
    item('console.table', 7.33, 6.05, { face: 'west' }),
    item('mirror.round', 7.52, 6.05, { face: 'west', params: { width: 0.8 } }),
    item('candles', 7.35, 5.72),
    item('vase', 7.35, 6.42),
    { ...item('basket', 7.33, 5.85, { face: 'west' }), transform: { position: { x: 7.33, y: 0.21, z: 5.85 }, rotationY: FACE.west, scale: { x: 1, y: 1, z: 1 } } },
    item('plant.ivy', 4.85, 7.45),
    item('art.print', 5.3, 7.86, { face: 'north', params: { width: 0.7, height: 1 }, finish: { art1: 'mat.plaster.clay', art2: 'mat.paint.charcoal', art3: 'mat.lacquer.green' } }),
  ];
}

function bedroom(): PlacedItem[] {
  return [
    item('rug', 10.1, 2.65, { params: { width: 2.9, depth: 2.3 } }),
    item('bed.double', 10.1, 3.1, { face: 'north', finish: { throw: 'mat.fabric.rust' } }),
    ...[9.0, 11.2].flatMap((x) => [item('nightstand', x, 3.92, { face: 'north' }), item('table.lamp', x, 3.92)]),
    ...[9.78, 10.42].map((x, i) => item('art.print', x, 4.12, { face: 'north', params: { width: 0.52, height: 0.72 }, ...(i && { finish: { art1: 'mat.paint.navy', art2: 'mat.paint.terracotta', art3: 'mat.paint.sage' } }) })),
    item('bench', 10.1, 1.72),
    item('throw.folded', 10.4, 1.72, { finish: { body: 'mat.fabric.cream' } }),
    item('wardrobe', 11.56, 1.3, { face: 'west', params: { width: 2 } }),
    item('dresser', 7.92, 1.6, { face: 'east' }),
    item('mirror.round', 7.68, 1.6, { face: 'east', params: { width: 0.8 } }),
    item('vase.branches', 7.92, 1.2, { params: { height: 0.7 } }),
    item('books.coffee', 7.92, 1.85, { face: 'east' }),
    item('curtains', 9.8, 0.24, { params: { width: 2.6, height: 2.6 } }),
    item('pendant.light', 9.6, 2.1),
  ];
}

function bathAndStudy(): PlacedItem[] {
  return [
    item('bathtub', 11.48, 5.15, { face: 'west' }),
    item('toilet', 10.25, 4.62),
    item('sink', 8.95, 4.5, { params: { width: 1.1 } }),
    item('mirror.round', 8.95, 4.28, { params: { width: 0.85 } }),
    ...[8.36, 9.54].map((x) => item('wall.sconce', x, 4.32)),
    item('plant.succulent', 9.36, 4.42),
    item('towel.rail', 9.6, 5.98, { face: 'north' }),
    item('rug', 10.62, 5.25, { face: 'east', params: { width: 1, depth: 0.8 }, finish: { body: 'mat.fabric.white' } }),
    item('plant.calathea', 10.85, 4.52),
    item('downlight', 8.9, 5.2),
    item('downlight', 10.7, 5.2),

    item('desk', 10.05, 7.5, { face: 'north' }),
    item('office.chair', 10.05, 6.95),
    item('laptop', 10.05, 7.42, { face: 'north' }),
    item('desk.lamp', 10.6, 7.5, { face: 'north' }),
    item('desk.set', 9.6, 7.45, { face: 'north' }),
    item('bookshelf', 11.7, 6.7, { face: 'west' }),
    item('art.ridges', 9.6, 6.18, { params: { width: 1.1, height: 0.75 } }),
    item('rug', 9.7, 6.95, { params: { width: 2, depth: 1.2 }, finish: { body: 'mat.fabric.gray' } }),
    item('plant', 8.1, 7.5),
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

/** A ready-made house with garden, its wiring, water and drains planned, used by the empty state and by `snap.mjs --project home`. */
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
  const project: Project = {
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
  // last: drains and rainwater need the garden, sockets the furniture
  const services = planServices(project);
  return { ...project, building: { ...building, floors: building.floors.map((f) => ({ ...f, services: services.get(f.id) })) } };
}

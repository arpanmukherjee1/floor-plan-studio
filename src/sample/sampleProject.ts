import { BUILTIN_MATERIALS } from '../catalog/materials';
import { defaultSettings, defaultSite } from '../lib/factory';
import { newId } from '../lib/id';
import {
  SCHEMA_VERSION,
  type Floor,
  type Opening,
  type PinnedNote,
  type PlacedItem,
  type Project,
  type Wall,
} from '../types/model';

function wall(x1: number, y1: number, x2: number, y2: number, thickness: number): Wall {
  return { id: newId(), start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, height: 2.7 };
}

function item(catalogItemId: string, x: number, z: number, rotationY = 0): PlacedItem {
  return {
    id: newId(),
    source: { kind: 'catalog', catalogItemId },
    transform: { position: { x, y: 0, z }, rotationY, scale: { x: 1, y: 1, z: 1 } },
  };
}

/** A small two-room apartment: the fixture of unit, e2e and snapshot tests. The sample users open is showHome.ts. */
export function createSampleProject(): Project {
  const now = new Date().toISOString();

  const bottom = wall(0, 0, 8, 0, 0.2);
  const right = wall(8, 0, 8, 6, 0.2);
  const top = wall(8, 6, 0, 6, 0.2);
  const left = wall(0, 6, 0, 0, 0.2);
  const divider = wall(5, 0, 5, 6, 0.1);

  const openings: Opening[] = [
    { id: newId(), kind: 'door', hostWallId: bottom.id, offset: 2, width: 0.9, height: 2.1, sillHeight: 0 },
    { id: newId(), kind: 'door', hostWallId: divider.id, offset: 4.5, width: 0.8, height: 2.1, sillHeight: 0 },
    { id: newId(), kind: 'window', hostWallId: top.id, offset: 5.5, width: 1.6, height: 1.2, sillHeight: 0.9 },
    { id: newId(), kind: 'window', hostWallId: right.id, offset: 3, width: 1.4, height: 1.2, sillHeight: 0.9 },
  ];

  const items: PlacedItem[] = [
    {
      id: newId(),
      source: { kind: 'catalog', catalogItemId: 'rug' },
      transform: { position: { x: 2.4, y: 0, z: 4.4 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } },
      params: { width: 2.5, depth: 1.8 },
      materialOverrides: { body: 'mat.fabric.cream' },
    },
    item('sofa.3seat', 2.4, 5.1, Math.PI),
    item('coffee.table', 2.4, 4.0),
    item('tv.unit', 2.4, 0.5),
    item('dining.table', 1.4, 1.9),
    item('dining.chair', 1.4, 1.0),
    item('plant', 0.6, 5.4),
    item('floor.lamp', 0.6, 4.4),
    item('pendant.light', 2.4, 3.0),
    item('bed.double', 6.6, 4.7),
    item('nightstand', 5.5, 4.9),
    item('wardrobe', 7.3, 0.6),
  ];

  const notes: PinnedNote[] = [
    { id: newId(), position: { x: 3.4, y: 2.6 }, title: 'Living room', body: 'Consider adding a rug under the coffee table.' },
  ];

  const floor: Floor = {
    id: newId(),
    name: 'Ground Floor',
    index: 0,
    elevation: 0,
    height: 2.7,
    walls: [bottom, right, top, left, divider],
    rooms: [], // auto-detected on load
    openings,
    items,
    notes,
    visible: true,
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name: 'Sample Apartment',
    createdAt: now,
    updatedAt: now,
    building: { id: newId(), floors: [floor] },
    uploadedAssets: [],
    materials: structuredClone(BUILTIN_MATERIALS),
    projectNotes: [
      { id: newId(), type: 'checklist', title: 'To do', order: 0, items: [
        { id: newId(), text: 'Pick paint colors', done: false },
        { id: newId(), text: 'Measure for blinds', done: false },
      ] },
    ],
    customObjects: [],
    site: defaultSite(),
    settings: defaultSettings(),
  };
}

import {
  SCHEMA_VERSION,
  type Floor,
  type Project,
  type ProjectSettings,
  type Site,
} from '../types/model';
import { newId } from './id';
import { BUILTIN_MATERIALS } from '../catalog/materials';

export const SLAB_THICKNESS = 0.2; // m between stacked floors

export function defaultSettings(): ProjectSettings {
  return {
    units: 'metric',
    gridSize: 0.5,
    snap: { grid: true, endpoint: true, angle: true, angleStepDeg: 15 },
    defaultWallThickness: 0.1,
    defaultWallHeight: 2.7,
  };
}

export function defaultSite(): Site {
  return {
    groundMaterialId: 'mat.ground.grass',
    facadeMaterialId: 'mat.plaster.stucco',
    zones: [],
    fences: [],
    roof: { kind: 'none', pitchDeg: 30, overhang: 0.4, materialId: 'mat.roof.grey' },
    sky: 'day',
    timeOfDay: 15,
    northDeg: 0,
  };
}

export function floorName(index: number): string {
  return index === 0 ? 'Ground Floor' : `Level ${index + 1}`;
}

export function createFloor(index: number, height = 2.7): Floor {
  return {
    id: newId(),
    name: floorName(index),
    index,
    elevation: index * (height + SLAB_THICKNESS),
    height,
    walls: [],
    rooms: [],
    openings: [],
    items: [],
    notes: [],
    visible: true,
  };
}

export function createEmptyProject(name = 'Untitled Plan'): Project {
  const now = new Date().toISOString();
  const settings = defaultSettings();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: newId(),
    name,
    createdAt: now,
    updatedAt: now,
    building: { id: newId(), floors: [createFloor(0, settings.defaultWallHeight)] },
    uploadedAssets: [],
    materials: structuredClone(BUILTIN_MATERIALS),
    projectNotes: [],
    customObjects: [],
    site: defaultSite(),
    settings,
  };
}

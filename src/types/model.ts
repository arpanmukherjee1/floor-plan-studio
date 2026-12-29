/**
 * Core data model — the single source of truth shared by the 2D editor and the 3D view.
 *
 * Conventions:
 *  - Canonical units are METERS everywhere. Conversion to metric/imperial happens only at the UI edge.
 *  - Plan space is 2D (x, y). It maps to world space as world = (x, 0, y), with +Y up (Three.js).
 *  - All ids are strings (crypto.randomUUID, except stable built-in catalog/material ids).
 */

export const SCHEMA_VERSION = 1;

export type Id = string;

export interface Vec2 {
  x: number;
  y: number;
}
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Transform {
  position: Vec3; // world meters
  rotationY: number; // yaw, radians
  scale: Vec3;
}

// ---------------------------------------------------------------------------
// Geometry entities (per floor)
// ---------------------------------------------------------------------------

export interface Wall {
  id: Id;
  start: Vec2;
  end: Vec2;
  thickness: number; // m
  height: number; // m (top of wall above floor)
}

export type OpeningKind = 'door' | 'window' | 'opening';

export interface Opening {
  id: Id;
  kind: OpeningKind;
  hostWallId: Id;
  offset: number; // m, along wall from start to opening center
  width: number; // m
  height: number; // m
  sillHeight: number; // m above floor (0 for doors, ~0.9 for windows)
  flipHinge?: boolean; // mirror door swing left/right
  flipFacing?: boolean; // mirror door swing in/out
  catalogItemId?: Id; // optional richer asset; otherwise a parametric frame
}

export interface Room {
  id: Id;
  name: string;
  boundary: Vec2[]; // closed polygon in plan space (no repeated last point)
  wallIds?: Id[]; // walls that bound it (auto-detected rooms)
  floorMaterialId: Id;
  ceilingMaterialId: Id;
  areaSqm: number; // cached shoelace area
  auto: boolean; // true = auto-detected (regenerated), false = manually drawn (sticky)
}

export interface PinnedNote {
  id: Id;
  position: Vec2; // plan space; floor implied by parent Floor
  title: string;
  body: string;
  color?: string;
  resolved?: boolean;
}

export type ItemSource =
  | { kind: 'catalog'; catalogItemId: Id }
  | { kind: 'uploaded'; assetId: Id };

export interface PlacedItem {
  id: Id;
  source: ItemSource;
  transform: Transform;
  params?: Record<string, number | string | boolean>; // parametric overrides
  materialOverrides?: Record<string, Id>; // builder material slot -> MaterialDef id
  name?: string;
  locked?: boolean;
}

export interface Floor {
  id: Id;
  name: string;
  index: number; // 0-based story, bottom -> top
  elevation: number; // world Y of finished floor (m)
  height: number; // floor-to-ceiling height (m)
  walls: Wall[];
  rooms: Room[];
  openings: Opening[];
  items: PlacedItem[];
  notes: PinnedNote[];
  visible: boolean;
}

export interface Building {
  id: Id;
  floors: Floor[]; // ordered bottom -> top by index
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

export type MaterialKind = 'pbr' | 'flat';
export type MaterialCategory =
  | 'wood'
  | 'tile'
  | 'fabric'
  | 'paint'
  | 'metal'
  | 'glass'
  | 'stone'
  | 'plant'
  | 'other';

export type TextureRef = { kind: 'bundled'; url: string } | { kind: 'uploaded'; assetId: Id };

export interface MaterialDef {
  id: Id;
  name: string;
  kind: MaterialKind;
  category?: MaterialCategory;
  flatColor: string; // used in flat / low-poly mode (and as fallback)
  pbr?: {
    baseColor: string;
    roughness: number;
    metalness: number;
    map?: TextureRef;
    repeat?: Vec2;
  };
  transparent?: boolean;
  opacity?: number; // 0..1 when transparent
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export type CatalogCategory =
  | 'seating'
  | 'tables'
  | 'beds'
  | 'storage'
  | 'kitchen'
  | 'appliances'
  | 'bathroom'
  | 'dining'
  | 'office'
  | 'lighting'
  | 'outdoor'
  | 'decor'
  | 'structural';

export interface ParamSpec {
  key: string;
  label: string;
  type: 'number' | 'enum' | 'boolean';
  default: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  unit?: 'length' | 'count' | 'none';
}

export type CatalogBuild =
  | { kind: 'parametric'; builderId: string; params: ParamSpec[]; footprint: { w: number; d: number } }
  | { kind: 'glb'; assetId: Id; footprint: { w: number; d: number } };

export interface CatalogItemDef {
  id: Id; // stable, e.g. "sofa.3seat"
  category: CatalogCategory;
  name: string;
  build: CatalogBuild;
  defaultMaterials?: Record<string, Id>;
  tags?: string[];
}

// ---------------------------------------------------------------------------
// Uploaded assets (custom GLB/GLTF) — bytes stored separately in IndexedDB
// ---------------------------------------------------------------------------

export interface UploadedAsset {
  id: Id;
  name: string;
  mime: string;
  byteSize: number;
  addedAt: string; // ISO
  footprint?: { w: number; d: number; h: number }; // measured bbox after first load
  thumbnail?: string; // data URL
}

// ---------------------------------------------------------------------------
// Project notes (panel)
// ---------------------------------------------------------------------------

export type ProjectNoteType = 'text' | 'checklist';

export interface ChecklistItem {
  id: Id;
  text: string;
  done: boolean;
}

export interface ProjectNote {
  id: Id;
  type: ProjectNoteType;
  title?: string;
  body?: string; // for text notes
  items?: ChecklistItem[]; // for checklist notes
  order: number;
}

// ---------------------------------------------------------------------------
// Settings (per project) + app-level enums
// ---------------------------------------------------------------------------

export type Units = 'metric' | 'imperial';

export interface SnapSettings {
  grid: boolean;
  endpoint: boolean;
  angle: boolean;
  angleStepDeg: number;
}

export interface ProjectSettings {
  units: Units;
  gridSize: number; // m
  snap: SnapSettings;
  defaultWallThickness: number; // m
  defaultWallHeight: number; // m
}

// ---------------------------------------------------------------------------
// Project (serialized shape; persisted + exported)
// ---------------------------------------------------------------------------

export interface Project {
  schemaVersion: number;
  id: Id;
  name: string;
  createdAt: string;
  updatedAt: string;
  building: Building;
  uploadedAssets: UploadedAsset[];
  materials: MaterialDef[];
  projectNotes: ProjectNote[];
  settings: ProjectSettings;
  thumbnailDataUrl?: string;
}

export interface ProjectSummary {
  id: Id;
  name: string;
  createdAt: string;
  updatedAt: string;
  thumbnailDataUrl?: string;
}

// ---------------------------------------------------------------------------
// View / editor enums + selection
// ---------------------------------------------------------------------------

export type EditorMode = 'design' | 'walkthrough';
export type CameraMode = 'firstPerson' | 'orbit';
export type Quality = 'realistic' | 'flat';
export type Theme = 'light' | 'dark' | 'system';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type EntityType = 'wall' | 'room' | 'opening' | 'item' | 'note';

export interface EntityRef {
  type: EntityType;
  id: Id;
}

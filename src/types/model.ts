/**
 * Core data model — the single source of truth shared by the 2D editor and the 3D view.
 *
 * Conventions:
 *  - Canonical units are METERS everywhere. Conversion to metric/imperial happens only at the UI edge.
 *  - Plan space is 2D (x, y). It maps to world space as world = (x, 0, y), with +Y up (Three.js).
 *  - All ids are strings (crypto.randomUUID, except stable built-in catalog/material ids).
 */

export const SCHEMA_VERSION = 4;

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
  /** Finish of each long face. `left` is the +perp(dir) side (see geometry/walls.ts wallQuad). Unset = auto:
   *  faces that look into a room use the default interior paint, all others use site.facadeMaterialId. */
  leftMaterialId?: Id;
  rightMaterialId?: Id;
  /** Finishes of single stretches of a face, over the two above: a long wall can pass several rooms. See geometry/wallFinishes.ts. */
  stretches?: WallStretch[];
}

/** Finish of part of a wall face, metres from the wall's start. */
export interface WallStretch {
  side: 'left' | 'right';
  from: number;
  to: number;
  materialId: Id;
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
  style?: string; // door: 'panel' | 'flush' | 'glazed' | 'sliding' · window: 'casement' | 'grid' | 'picture'
  materialId?: Id; // frame/leaf finish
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
  | { kind: 'uploaded'; assetId: Id }
  | { kind: 'custom'; customObjectId: Id }; // see CustomObject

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
  /** Phone scan shown as an underlay/reference for this floor. */
  scan?: ScanRef;
  /** Wiring, water, drainage and air. Made by services/, edited in the Services panel. */
  services?: FloorServices;
  /** Load-bearing frame: columns, beams, trusses, footings. */
  structure?: StructuralMember[];
}

// ---------------------------------------------------------------------------
// Building services and structure
// ---------------------------------------------------------------------------

export type ServiceSystem =
  | 'power' | 'lighting' | 'data' | 'coldWater' | 'hotWater' | 'drainage' | 'rainwater' | 'ventilation' | 'heating' | 'gas' | 'fire';

/** Something a run ends at: socket, switch, lamp outlet, tap, waste, extract fan, consumer unit, manhole … */
export interface ServicePoint {
  id: Id;
  system: ServiceSystem;
  /** Symbol and meaning, see services/kinds.ts. */
  kind: string;
  /** x, z on the plan; y = height above this floor (negative = below it). */
  position: Vec3;
  rotationY: number;
  wallId?: Id; // fixed to this wall
  itemId?: Id; // serves this item (a lamp, a washbasin)
  circuitId?: Id;
  label?: string;
  load?: number; // W for electricity, discharge or loading units for water
  /** Made by the generator, so generating again may replace it. Moving it by hand clears this. */
  auto?: boolean;
}

/** A cable route, pipe or duct as a polyline. Coordinates as ServicePoint.position. */
export interface ServiceRun {
  id: Id;
  system: ServiceSystem;
  path: Vec3[];
  size: number; // mm: pipe or duct diameter; conductor area in mm2 for cables
  fromId?: Id;
  toId?: Id;
  circuitId?: Id;
  slope?: number; // fall, 0.02 = 1:50
  label?: string;
  auto?: boolean;
}

export interface ServiceCircuit {
  id: Id;
  name: string;
  system: ServiceSystem;
  breaker: number; // A
  cable: number; // mm2
  rcd: boolean;
}

export interface FloorServices {
  points: ServicePoint[];
  runs: ServiceRun[];
  circuits: ServiceCircuit[];
}

export type MemberKind = 'column' | 'beam' | 'truss' | 'purlin' | 'brace' | 'footing' | 'stripFooting' | 'step';

/** Straight structural member between two points (x, z on the plan, y above this floor). A footing is a short vertical one. */
export interface StructuralMember {
  id: Id;
  kind: MemberKind;
  from: Vec3;
  to: Vec3;
  section: { shape: 'rect' | 'round' | 'I' | 'truss'; w: number; d: number }; // m
  materialId: Id;
  rotation?: number; // about its own axis, radians
  label?: string;
  auto?: boolean;
}

/** Paint on the ground or on a floor: pitch lines, parking bays, warehouse aisles. */
export interface SurfaceMarking {
  id: Id;
  name: string;
  points: Vec2[];
  closed: boolean;
  filled: boolean;
  width: number; // m, of the line
  color: string; // '#rrggbb'
  dash?: number; // m
  group?: string; // moved and deleted together, e.g. one football pitch
  floorId?: Id; // unset = outside, on the ground
}

/** A captured room mesh (GLB in uploadedAssets) aligned to the plan. */
export interface ScanRef {
  assetId: Id;
  /** Plan-space placement of the scan's own origin, applied after rotation. */
  offset: Vec3;
  rotationY: number;
  visible: boolean;
  opacity: number; // 0..1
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
    /** Folder name in public/assets/textures (diff/nor/rough.jpg). See catalog/textureLibrary.ts. */
    textureSet?: string;
    /** User-supplied maps; take priority over textureSet. */
    normalMap?: TextureRef;
    roughnessMap?: TextureRef;
    /** Real-world size of one texture repeat, in meters. */
    tileSize?: number;
    /** Texture rotation in degrees. */
    textureRotation?: number;
    /** Flip every other repeat, so a photo that isn't seamless shows no hard joints. */
    mirrorRepeat?: boolean;
    normalScale?: number;
    /** Multiply the photo texture by baseColor (true) or show it untinted (default). */
    tint?: boolean;
    clearcoat?: number;
    sheen?: number;
    transmission?: number;
    emissive?: string;
    emissiveIntensity?: number;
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
  | 'structural'
  | 'electronics'
  | 'garden';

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

/** Photo-scanned model shipped in public/assets/models. Rendered instead of the parametric builder. */
export interface CatalogModel {
  /** Folder + file name, e.g. "sofa_02". */
  model: string;
  /** Use only these root node names (packs such as plants hold several variants side by side). */
  nodes?: string[];
  /** Rotate the source so its front faces +Z, radians. */
  yaw?: number;
  /** Real size in meters after normalisation; the mesh is fitted to it. */
  size: { w: number; h: number; d: number };
}

export type CatalogMount = 'floor' | 'wall' | 'ceiling' | 'surface';

export interface CatalogItemDef {
  id: Id; // stable, e.g. "sofa.3seat"
  category: CatalogCategory;
  name: string;
  build: CatalogBuild;
  defaultMaterials?: Record<string, Id>;
  tags?: string[];
  model?: CatalogModel;
  mount?: CatalogMount; // default 'floor'
}

// ---------------------------------------------------------------------------
// Custom objects (built in the Object Studio, src/objects)
// ---------------------------------------------------------------------------

export type PartShape = 'box' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'lathe' | 'extrude' | 'mesh';

/** One editable solid. Geometry is derived by objects/buildPart.ts; nothing generated is stored. */
export interface CustomPart {
  id: Id;
  name: string;
  shape: PartShape;
  size: Vec3; // overall bounding size, m
  position: Vec3; // part centre, object-local, +Y up, y=0 is the floor
  rotation: Vec3; // euler XYZ, radians
  materialId: Id;
  bevel: number; // edge radius, m
  subdivision: number; // Catmull-Clark levels, 0..3
  taper: number; // -1..1, top scale = 1 - taper
  twist: number; // radians over the height
  bend: number; // radians over the height
  /** lathe: (radius, height) silhouette 0..1; extrude: outline 0..1. */
  profile?: Vec2[];
  /** shape 'mesh': editable cage (quads/triangles/ngons), normalised to -0.5..0.5. */
  mesh?: { positions: number[]; faces: number[][] };
  /** Soft, irregular folds in the surface, depth in m. For upholstery; needs subdivision to show. */
  wrinkle?: number;
  /** Texture placement on this part only, on top of the material's own. Shift in m, rotation in radians. */
  texture?: { scale: number; rotation: number; x: number; y: number };
  /** Parts with the same group name are selected and moved together. */
  group?: string;
  hidden?: boolean;
}

export interface CustomObject {
  id: Id;
  name: string;
  parts: CustomPart[];
  mount?: CatalogMount;
  thumbnail?: string; // data URL
  animation?: ObjectAnimation;
}

// ---------------------------------------------------------------------------
// Animation
// ---------------------------------------------------------------------------

export type Easing = 'linear' | 'smooth' | 'bounce' | 'step';

/** One moving property of a part, a group of parts or the whole object. */
export interface AnimationTrack {
  id: Id;
  target: { kind: 'part'; id: Id } | { kind: 'group'; name: string } | { kind: 'object' };
  /** move: metres added · turn: radians added · size: factor */
  channel: 'move' | 'turn' | 'size';
  axis: 'x' | 'y' | 'z';
  keys: { t: number; v: number }[]; // seconds, ascending
  easing: Easing;
  /** Point that turning and sizing happen around, object-local. Unset = centre of the target. */
  pivot?: Vec3;
}

export interface ObjectAnimation {
  duration: number; // s
  repeat: 'loop' | 'pingpong' | 'once';
  /** always: runs by itself · near: while the viewer is close · click: each click plays it, or back again */
  trigger: 'always' | 'near' | 'click';
  tracks: AnimationTrack[];
}

/** A short film of the project: shots played one after the other. */
export interface Film {
  id: Id;
  name: string;
  shots: FilmShot[];
}

export interface FilmShot {
  id: Id;
  duration: number; // s
  caption?: string;
  /** Camera path, world. Two or more points are flown through smoothly. */
  camera: { position: [number, number, number]; target: [number, number, number] }[];
  fov: number;
  timeOfDay?: [number, number]; // from, to (hours)
  /** How much of the building stands, from 0 (bare ground) to 1 (finished): a construction sequence. */
  build?: [number, number];
  /** Services drawn through the walls in this shot. */
  systems?: ServiceSystem[];
}

// ---------------------------------------------------------------------------
// Site (everything outside the walls)
// ---------------------------------------------------------------------------

export type SiteZoneKind = 
  | 'lawn' | 'patio' | 'deck' | 'path' | 'driveway' | 'bed' | 'gravel' | 'pool'
  | 'pitch' | 'court' | 'road'; // sports ground, hard court, public road or yard

/** What grows in a planting bed: a mix the app composes, one group of plants, or trees of one species. */
export type BedPlanting =
  | 'mixed' | 'lavender' | 'grasses' | 'flowers' | 'shrubs' | 'box' | 'groundcover'
  | 'maple' | 'olive' | 'birch' | 'cherry' | 'cypress';

export interface SiteZone {
  id: Id;
  name: string;
  kind: SiteZoneKind;
  boundary: Vec2[];
  materialId: Id;
  height: number; // m above ground (deck/patio); water depth for a pool
  planting?: BedPlanting; // beds only; unset = 'mixed'
}

export type RoofKind = 'none' | 'flat' | 'gable' | 'hip';

export interface RoofSettings {
  kind: RoofKind;
  pitchDeg: number;
  overhang: number; // m
  materialId: Id;
}

export interface FenceRun {
  id: Id;
  points: Vec2[];
  height: number;
  style: 'slat' | 'picket' | 'hedge' | 'wall';
  materialId: Id;
}

export interface Site {
  groundMaterialId: Id;
  facadeMaterialId: Id;
  zones: SiteZone[];
  fences: FenceRun[];
  roof: RoofSettings;
  sky: SkyPreset;
  timeOfDay: number; // 0..24, drives the sun
  northDeg: number; // clockwise from plan -Y
  markings?: SurfaceMarking[];
}

export type SkyPreset = 'day' | 'sunset' | 'garden' | 'night';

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
// Saved camera positions
// ---------------------------------------------------------------------------

export interface Viewpoint {
  id: Id;
  name: string;
  position: [number, number, number]; // world
  target: [number, number, number];
  fov: number; // degrees
  mode: CameraMode;
  floorId: Id | null;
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
  /** Rules the services and construction drawings follow. Unset = 'eu'. */
  buildingCode?: BuildingCode;
}

/** eu: IEC/EN with UK practice · in: NBC/IS · us: NEC/IPC */
export type BuildingCode = 'eu' | 'in' | 'us';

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
  customObjects: CustomObject[];
  site: Site;
  /** Saved camera positions for the 3D view and photos. */
  viewpoints?: Viewpoint[];
  films?: Film[];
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

/** design = 2D plan · walkthrough = 3D · objects = Object Studio · scan = phone capture/import */
export type EditorMode = 'design' | 'walkthrough' | 'objects' | 'scan';
export type CameraMode = 'firstPerson' | 'orbit';
export type Quality = 'realistic' | 'flat';
export type Theme = 'light' | 'dark' | 'system';
export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export type EntityType = 'wall' | 'room' | 'opening' | 'item' | 'note' | 'zone' | 'fence' | 'servicePoint' | 'member' | 'marking';

export interface EntityRef {
  type: EntityType;
  id: Id;
}

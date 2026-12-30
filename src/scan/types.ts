import type { Id, MaterialDef, OpeningKind, Vec2, Vec3 } from '../types/model';

/**
 * Data passed between the scan stages:  capture or file -> RoomScan -> scanToPlan -> PlanDraft -> review -> project.
 * Scan space is metres, +Y up, origin wherever the phone started. Plan space is the project's (x, y).
 */

export type Point3 = [number, number, number];

/** Triangles sharing one photo sheet. `page` is an index into ScanMesh.pages, -1 = coloured by vertex. */
export interface MeshGroup {
  page: number;
  start: number; // first entry in `indices`
  count: number;
}

export interface ScanMesh {
  positions: Float32Array;
  normals: Float32Array; // point into the room
  indices: Uint32Array;
  /** sRGB bytes, 3 per vertex. */
  colors?: Uint8Array;
  uvs?: Float32Array;
  groups: MeshGroup[];
  /** Photo sheets as JPEG/PNG. */
  pages: Blob[];
}

export type MarkerKind = 'door' | 'window' | 'furniture' | 'other';

export interface ScanMarker {
  id: Id;
  kind: MarkerKind;
  label: string;
  position: Point3;
}

export type CaptureMode = 'room' | 'walkthrough';

/** One finished capture: the mesh plus everything known about it. */
export interface RoomScan {
  name: string;
  mesh: ScanMesh;
  markers: ScanMarker[];
  /** Where the phone went, (x, z). */
  path: [number, number][];
  /** Camera position and hit point of a sample of depth readings, 6 numbers each. Proves a hole was looked through. */
  sightLines?: Float32Array;
  /** Compass north as a direction in scan (x, z), when readings agreed. */
  north?: [number, number];
  source: 'phone' | 'demo' | 'file';
  capturedAt: string;
}

/** Result of the conversion and what the review screen edits. Plan space, metres. */
export interface PlanDraft {
  walls: DraftWall[];
  openings: DraftOpening[];
  items: DraftItem[];
  height: number;
  /** false when no ceiling was scanned and `height` is a guess. */
  heightMeasured: boolean;
  floorMaterialId: Id;
  /** Floor finish per detected room, found again by a point inside the room. */
  roomFloors: { at: Vec2; materialId: Id }[];
  /** Average scanned colours, '#rrggbb'. */
  floorColor?: string;
  wallColor?: string;
  /** Wall paints that are not in the palette, in the colour of the photos. */
  paints: MaterialDef[];
  /** Maps scan space onto the plan: scale, then rotate by `rotation` (plan rotation), then add `offset`. */
  placement: ScanPlacement;
  warnings: string[];
}

export interface ScanPlacement {
  offset: Vec3;
  rotation: number;
  scale: number;
}

interface Detected {
  id: Id;
  confidence: number; // 0..1
  include: boolean;
}

export interface DraftWall extends Detected {
  start: Vec2;
  end: Vec2;
  thickness: number;
  /** true when both faces were scanned, so the thickness is a measurement. */
  measuredThickness: boolean;
  /** Paint of the scanned faces; sides as in Wall. */
  leftMaterialId?: Id;
  rightMaterialId?: Id;
}

export interface DraftOpening extends Detected {
  wallId: Id;
  kind: OpeningKind;
  offset: number;
  width: number;
  height: number;
  sillHeight: number;
  /** Door swing as in Opening, when it is known. */
  flipHinge?: boolean;
  flipFacing?: boolean;
}

export interface DraftItem extends Detected {
  catalogItemId: Id;
  center: Vec2;
  /** Measured box: w across the front, d front to back. */
  size: { w: number; d: number; h: number };
  rotation: number; // plan rotation, front faces +Z at 0
  /** Material per slot of the catalog item, matched to the photos. */
  finish?: Record<string, Id>;
}

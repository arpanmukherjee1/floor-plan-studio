import type { BufferGeometry } from 'three';
import type { Wells } from '../../geometry/stairwell';
import type { EntityRef, Floor, Id } from '../../types/model';

/** What the shell builders produce. The live view (BuildingShell) and the GLB export (toObject3D) both consume it. */

export type Surface = 'left' | 'right' | 'floor' | 'ceiling';

export interface ShellPart {
  geometry: BufferGeometry; // UVs in metres
  materialId: Id;
  surface?: Surface; // which finish a click on this mesh edits
  castShadow: boolean;
}

/** A door leaf that can move. Its parts are drawn at rest: front doors shut, inside doors ajar. */
export interface ShellLeaf {
  parts: ShellPart[];
  /** To the other state: turning about a vertical line at x, z of the node, or sliding along x. */
  move: { kind: 'turn'; x: number; z: number; angle: number } | { kind: 'slide'; by: number };
  /** Rests shut, so it opens for people. */
  shut: boolean;
}

/** One pickable thing. Coordinates are floor-local: y = 0 is the finished floor. */
export interface ShellNode {
  ref: EntityRef;
  position: [number, number, number];
  rotationY: number;
  parts: ShellPart[];
  leaves?: ShellLeaf[];
}

export interface ShellOptions {
  facadeMaterialId: Id;
  /** Draw ceilings (walkthrough, photo) or leave the storey open from above (dollhouse). */
  ceiling: boolean;
  /** Close the storey with a slab above the ceiling. Off when a roof covers it. */
  topSlab: boolean;
  /** Mouldings, hardware and rounded edges. Off for the fast flat view. */
  detail: boolean;
}

export type ShellFloor = Pick<Floor, 'walls' | 'openings' | 'rooms' | 'height' | 'index'> & { wells?: Wells };

/** Finishes the document does not store. */
export const TRIM = {
  paint: 'mat.lacquer.white',
  metal: 'mat.metal.steel',
  glass: 'mat.glass.clear',
  stone: 'mat.plaster.stucco', // reads as cast stone on sills and steps
  gasket: 'mat.metal.black',
} as const;

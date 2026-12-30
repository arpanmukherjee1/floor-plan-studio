import type { Vec2 } from '../types/model';

/**
 * Data passed between the import steps:  file -> PagePicture (+ PageText) -> detect/ -> FoundPlan -> toDraft -> PlanDraft.
 * Everything up to FoundPlan is in pixels of the straightened page, y down, like the plan.
 */

/** Grey picture, 0 = black. */
export interface Raster {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Vector line work of a PDF page, in page pixels, in drawing order. */
export type Primitive =
  | { kind: 'line'; points: number[]; closed: boolean; width: number; grey: number; dashed?: boolean }
  | { kind: 'fill'; rings: number[][]; grey: number };

export interface PageText {
  text: string;
  /** Middle of the text. */
  at: Vec2;
  width: number;
  height: number;
  /** Reading direction, radians. */
  angle: number;
}

export interface FoundOpening {
  /** gap: nothing is drawn in it. */
  kind: 'door' | 'window' | 'gap';
  /** Along the wall from its start. */
  from: number;
  to: number;
  /** Which side the door is hung on and opens to; same meaning as in Opening. */
  flipHinge?: boolean;
  flipFacing?: boolean;
  confidence: number;
}

export interface FoundWall {
  start: Vec2;
  end: Vec2;
  thickness: number;
  /** line: drawn as a single thin line, so the thickness is unknown. */
  style: 'solid' | 'hollow' | 'line';
  confidence: number;
  openings: FoundOpening[];
}

export interface FoundPlan {
  width: number;
  height: number;
  /** How far the page was turned to straighten it, radians. */
  angle: number;
  walls: FoundWall[];
  /** Flights of stairs: middle, size across and along the walking direction, walking direction. */
  stairs: { at: Vec2; across: number; run: number; vertical: boolean }[];
}

/** Metres per pixel and how we know. */
export interface PlanScale {
  metresPerPixel: number;
  /** dimensions: written lengths · printed: "1:100" · claude: read from the picture · typed: by the person · guess: from door widths */
  source: 'dimensions' | 'printed' | 'claude' | 'typed' | 'guess';
  /** Shown to the person. */
  reason: string;
  trusted: boolean;
}

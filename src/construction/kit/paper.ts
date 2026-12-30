import type { Vec2 } from '../../types/model';

/** Sheet sizes, scales and how a drawing is fitted on them. All in mm on paper. */

export type PaperId = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';
export const PAPERS: { id: PaperId; w: number; h: number }[] = [
  { id: 'A4', w: 297, h: 210 },
  { id: 'A3', w: 420, h: 297 },
  { id: 'A2', w: 594, h: 420 },
  { id: 'A1', w: 841, h: 594 },
  { id: 'A0', w: 1189, h: 841 },
];
export const paperOf = (id: PaperId) => PAPERS.find((p) => p.id === id)!;

export const MARGIN = 10;
/** Column on the right with notes, legend and title block. */
export const COLUMN = 78;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where drawings go on a sheet. */
export function drawingArea(id: PaperId): Rect {
  const p = paperOf(id);
  return { x: MARGIN, y: MARGIN, w: p.w - 2 * MARGIN - COLUMN, h: p.h - 2 * MARGIN };
}

export const SCALES = [5, 10, 20, 50, 100, 200, 250, 500, 1000, 2000];

/** The largest standard scale at which something of this size (m) fits. */
export function fitScale(size: { w: number; h: number }, space: { w: number; h: number }, scales = SCALES): number {
  return scales.find((s) => (size.w * 1000) / s <= space.w && (size.h * 1000) / s <= space.h) ?? SCALES.at(-1)!;
}

export interface Fit {
  paper: PaperId;
  scale: number;
  /** Parts the drawing is cut into when even the largest sheet is too small. */
  cols: number;
  rows: number;
}

/**
 * Sheet and scale for a drawing. A fixed scale is kept: the sheet grows up to A0, then the drawing is split over several sheets.
 * Without one the scale follows from the sheet, but never gets coarser than `coarsest` before the sheet grows.
 */
export function fitDrawing(size: { w: number; h: number }, room: number, paper: PaperId, scale: number | null, coarsest = 100): Fit {
  const from = PAPERS.findIndex((p) => p.id === paper);
  const space = (id: PaperId) => {
    const a = drawingArea(id);
    return { w: a.w - 2 * room, h: a.h - 2 * room - 10 };
  };
  if (!scale) {
    for (const p of PAPERS.slice(from)) {
      const s = fitScale(size, space(p.id), SCALES.filter((x) => x >= 50));
      if (s <= coarsest) return { paper: p.id, scale: s, cols: 1, rows: 1 };
    }
    // very large sites: the chosen sheet at whatever scale fits
    return { paper, scale: fitScale(size, space(paper), SCALES.filter((x) => x >= 50)), cols: 1, rows: 1 };
  }
  const mm = { w: (size.w * 1000) / scale, h: (size.h * 1000) / scale };
  for (const p of PAPERS.slice(from)) {
    const s = space(p.id);
    if (mm.w <= s.w && mm.h <= s.h) return { paper: p.id, scale, cols: 1, rows: 1 };
  }
  const s = space(paper);
  return { paper, scale, cols: Math.ceil(mm.w / s.w), rows: Math.ceil(mm.h / s.h) };
}

/** Maps metres to paper. `p` takes plan or elevation coordinates, y down. */
export class View {
  constructor(readonly scale: number, readonly ox: number, readonly oy: number) {}
  /** mm per metre */
  get k(): number {
    return 1000 / this.scale;
  }
  p = (q: Vec2): Vec2 => ({ x: this.ox + q.x * this.k, y: this.oy + q.y * this.k });
  xy = (x: number, y: number): Vec2 => this.p({ x, y });
}

export const overlaps = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/** Keeps texts off each other: every label asks here for a free place. */
export class Labels {
  readonly boxes: Rect[] = [];

  /** Marks a place as used: a symbol, a dimension, a wall. */
  block(r: Rect): void {
    this.boxes.push(r);
  }

  /** Keeps labels off a line. */
  blockLine(a: Vec2, b: Vec2, r = 0.5): void {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2.5));
    for (let i = 0; i <= n; i++) this.block({ x: a.x + ((b.x - a.x) * i) / n - r, y: a.y + ((b.y - a.y) * i) / n - r, w: 2 * r, h: 2 * r });
  }

  free(r: Rect, gap = 0.3): boolean {
    return !this.boxes.some((b) => overlaps(r, b, gap));
  }

  /**
   * A place for a w x h box near `at`: the wished offsets first, then ever wider circles. `within` keeps it on the drawing.
   * Null when there is no room at all.
   */
  place(at: Vec2, w: number, h: number, near: Vec2[] = [], within?: Rect, reach = 40): Rect | null {
    const box = (d: Vec2): Rect => ({ x: at.x + d.x - w / 2, y: at.y + d.y - h / 2, w, h });
    const ok = (r: Rect) => this.free(r) && (!within || (r.x >= within.x && r.y >= within.y && r.x + r.w <= within.x + within.w && r.y + r.h <= within.y + within.h));
    for (const d of near) {
      const r = box(d);
      if (ok(r)) return this.take(r);
    }
    for (let d = 1.5; d < reach; d += 1.2) {
      const n = Math.max(8, Math.round(d * 2.5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI;
        const r = box({ x: Math.cos(a) * (d + w / 2), y: Math.sin(a) * (d + h / 2) });
        if (ok(r)) return this.take(r);
      }
    }
    return null;
  }

  private take(r: Rect): Rect {
    this.boxes.push(r);
    return r;
  }
}

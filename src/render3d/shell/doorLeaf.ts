import type { BufferGeometry } from 'three';
import type { DoorStyle } from '../../geometry/openings';
import { faceGrid, type Rect } from '../../geometry/wallFace';
import type { Id } from '../../types/model';
import { mouldFrame, softBox, type Section } from './moulding';
import { PartBin, place, Quads } from './partBin';
import { TRIM } from './types';

/** Door leaves, modelled around x = 0 and z = 0 with the bottom edge at y = 0. Both faces are the same. */

export const LEAF_DEPTH = 0.04;
export const HANDLE_HEIGHT = 1.0;

const STILE = 0.11;
const GLASS_DEPTH = 0.008;

/** From the raised field, down into the groove, up the ogee to the face of the stile. (distance outside the panel, z) */
const PANEL_MOULD: Section = [
  [-0.07, -0.004], [-0.048, -0.011], [-0.024, -0.011], [-0.02, -0.007], [-0.013, -0.004], [-0.008, -0.001], [-0.004, 0], [0, 0],
];
const FIELD_INSET = 0.07;

export function buildLeaf(style: DoorStyle, w: number, h: number, material: Id, detail: boolean): PartBin {
  const bin = new PartBin();
  if (style === 'flush' || (!detail && style === 'panel')) {
    bin.add(material, softBox(w, h, LEAF_DEPTH, detail ? 0.003 : 0, 'y'), place(0, h / 2, 0));
    return bin;
  }
  const holes = style === 'panel' ? panelRects(w, h) : [glassRect(w, h, style === 'sliding' ? 0.055 : STILE, style === 'sliding' ? 0.08 : 0.2)];
  const front = LEAF_DEPTH / 2;
  for (const yaw of [0, Math.PI]) {
    const at = place(0, 0, yaw ? -front : front, yaw);
    bin.add(material, joineryFace(w, h, holes), at);
    if (style !== 'panel') continue;
    for (const r of holes) {
      // The turned face mirrors x, so mirror the panel back into its hole.
      const rect = yaw ? { ...r, x0: -r.x1, x1: -r.x0 } : r;
      bin.add(material, mouldFrame(rect, PANEL_MOULD), at);
      const field = { x0: rect.x0 + FIELD_INSET, x1: rect.x1 - FIELD_INSET, y0: rect.y0 + FIELD_INSET, y1: rect.y1 - FIELD_INSET };
      bin.add(material, face(field, -0.004, 'y'), at);
    }
  }
  // Edge band with softened arrises
  const e = 0.002;
  bin.add(
    material,
    mouldFrame({ x0: -w / 2 + e, x1: w / 2 - e, y0: e, y1: h - e }, [[0, front], [e, front - e], [e, e - front], [0, -front]]),
  );
  if (style !== 'panel') addGlazing(bin, material, holes[0], style === 'glazed', detail);
  return bin;
}

function addGlazing(bin: PartBin, material: Id, r: Rect, bars: boolean, detail: boolean): void {
  const front = LEAF_DEPTH / 2;
  // Rebate with a sloping bead down to the glass on both faces
  bin.add(material, mouldFrame(r, [[0, -front], [-0.01, -0.005], [-0.01, 0.005], [0, front]]));
  const [w, h] = [r.x1 - r.x0, r.y1 - r.y0];
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  bin.add(TRIM.glass, softBox(w - 0.01, h - 0.01, GLASS_DEPTH, 0), place(cx, cy, 0), { castShadow: false });
  if (!bars || !detail) return;
  const cols = Math.max(1, Math.round(w / 0.32));
  const rows = Math.max(2, Math.round(h / 0.4));
  for (let i = 1; i < cols; i++) bin.add(material, softBox(0.022, h, 0.026, 0.005, 'y'), place(r.x0 + (w * i) / cols, cy, 0));
  for (let j = 1; j < rows; j++) bin.add(material, softBox(w, 0.022, 0.0255, 0.005), place(cx, r.y0 + (h * j) / rows, 0));
}

/** Two panels with the lock rail at handle height; low leaves get one, wide leaves split in columns. */
function panelRects(w: number, h: number): Rect[] {
  const stile = Math.min(STILE, w * 0.18);
  const rows: [number, number][] = h > 1.5 ? [[0.2, HANDLE_HEIGHT - 0.1], [HANDLE_HEIGHT + 0.05, h - STILE]] : [[0.15, h - STILE]];
  const cols = Math.max(1, Math.round((w - stile) / 0.75));
  const pw = (w - stile * (cols + 1)) / cols;
  return rows.flatMap(([y0, y1]) =>
    Array.from({ length: cols }, (_, i) => {
      const x0 = -w / 2 + stile + i * (pw + stile);
      return { x0, x1: x0 + pw, y0, y1 };
    }),
  );
}

function glassRect(w: number, h: number, stile: number, bottom: number): Rect {
  return { x0: -w / 2 + stile, x1: w / 2 - stile, y0: bottom, y1: h - stile };
}

/** Front face around the holes; grain follows the stiles, and turns along the rails between them. */
function joineryFace(w: number, h: number, holes: Rect[]): BufferGeometry {
  const e = 0.002;
  const q = new Quads();
  const { cells } = faceGrid({ x0: -w / 2 + e, x1: w / 2 - e, y0: e, y1: h - e }, holes);
  for (const c of cells) {
    const rail = holes.some((r) => c.x0 >= r.x0 - 1e-6 && c.x1 <= r.x1 + 1e-6);
    addFace(q, c, 0, rail ? 'x' : 'y');
  }
  return q.build();
}

function face(r: Rect, z: number, grain: 'x' | 'y'): BufferGeometry {
  const q = new Quads();
  addFace(q, r, z, grain);
  return q.build();
}

function addFace(q: Quads, r: Rect, z: number, grain: 'x' | 'y'): void {
  const uv = (x: number, y: number): [number, number] => (grain === 'x' ? [x, y] : [y, x]);
  q.quad(
    [r.x0, r.y0, z], [r.x1, r.y0, z], [r.x1, r.y1, z], [r.x0, r.y1, z],
    [uv(r.x0, r.y0), uv(r.x1, r.y0), uv(r.x1, r.y1), uv(r.x0, r.y1)],
  );
}


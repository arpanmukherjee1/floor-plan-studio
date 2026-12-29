import type { Matrix4 } from 'three';
import { windowStyle } from '../../geometry/openings';
import type { Rect } from '../../geometry/wallFace';
import type { Opening } from '../../types/model';
import { addWindowHandle } from './hardware';
import { mouldFrame, mouldRun, softBox, type Section } from './moulding';
import { place, type PartBin } from './partBin';
import type { OpeningFrame } from './openingShell';
import { TRIM } from './types';

/**
 * Windows: outer frame set towards the outside of the wall, sashes with beaded glass, a board inside
 * and a stone sill outside.
 */

const FRAME = 0.05; // visible width of the outer frame
const FRAME_DEPTH = 0.07;
const SASH = 0.045;
const SASH_DEPTH = 0.056;
const SASH_STEP = 0.014; // how far sashes stand proud of the frame, inwards
const BOARD = 0.022;

export function buildWindow(bin: PartBin, o: Opening, f: OpeningFrame): void {
  const style = windowStyle(o);
  const material = o.materialId ?? TRIM.paint;
  const out = f.outside || -1; // interior windows: pretend the right side is outdoors
  // Deep walls get the frame near the facade, as built; thin ones keep it central.
  const z = out * Math.max(0, f.wallDepth / 2 - 0.05 - FRAME_DEPTH / 2);
  const hole: Rect = { x0: -f.width / 2, x1: f.width / 2, y0: f.y0, y1: f.y1 };
  const inner = inset(hole, FRAME);
  const d = FRAME_DEPTH / 2;
  const bead = style === 'picture';

  // Modelled with +z indoors, then turned to match the wall.
  const at = place(0, 0, z, out > 0 ? Math.PI : 0);
  bin.add(
    material,
    mouldFrame(inner, bead ? beadSection(FRAME, d, d) : [[0, -d + 0.003], [0, d - 0.003], [0.003, d], [FRAME, d], [FRAME, -d], [0.003, -d], [0, -d + 0.003]]),
    at,
  );

  const width = inner.x1 - inner.x0;
  const height = inner.y1 - inner.y0;
  const count = Math.max(1, bead ? Math.ceil(width / 2.4) : Math.round(width / 0.75));
  const post = bead ? FRAME : 0;
  const lite = (width - post * (count - 1)) / count;
  for (let i = 0; i < count; i++) {
    const x0 = inner.x0 + i * (lite + post);
    const cell: Rect = { x0, x1: x0 + lite, y0: inner.y0, y1: inner.y1 };
    if (bead) {
      addGlass(bin, cell, 0, at);
      if (i > 0) bin.add(material, softBox(post, height, FRAME_DEPTH, 0.004, 'y'), at.clone().multiply(place(x0 - post / 2, (cell.y0 + cell.y1) / 2, 0)));
      continue;
    }
    const lap = 0.008; // sashes overlap the frame, and meet each other with a shadow gap
    const outer: Rect = { x0: cell.x0 + (i ? 0.0015 : -lap), x1: cell.x1 + (i < count - 1 ? -0.0015 : lap), y0: cell.y0 - lap, y1: cell.y1 + lap };
    const glass = inset(outer, SASH);
    const sd = SASH_DEPTH / 2;
    bin.add(material, mouldFrame(glass, beadSection(SASH, sd, sd)), at.clone().multiply(place(0, 0, SASH_STEP)));
    addGlass(bin, glass, SASH_STEP, at);
    if (f.detail) bin.add(TRIM.gasket, mouldFrame(outer, [[0, d + 0.0008], [0.0025, d + 0.0008]]), at, { castShadow: false });
    if (style === 'grid') addGlazingBars(bin, glass, material, at);
    if (f.detail) {
      // Pairs lock where they meet; a single sash locks opposite its hinges.
      const lockRight = count > 1 ? i % 2 === 0 : !o.flipHinge;
      const hx = lockRight ? outer.x1 - SASH / 2 : outer.x0 + SASH / 2;
      if (count === 1 || i % 2 === 0) {
        addWindowHandle(bin, at.clone().multiply(place(hx, (outer.y0 + outer.y1) / 2, SASH_STEP + sd)));
      }
    }
  }
  if (f.y0 > 0.1) addSills(bin, f, z, out);
}

const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, x1: r.x1 - d, y0: r.y0 + d, y1: r.y1 - d });

/** Bar with a sloping bead towards the glass on both faces, so the edge catches light. */
function beadSection(width: number, front: number, back: number): Section {
  const b = 0.009;
  return [
    [0, -0.011], [0, 0.011], [b * 0.5, front - 0.012], [b, front - 0.003], [b + 0.004, front], [width - 0.003, front], [width, front - 0.003],
    [width, 0.003 - back], [width - 0.003, -back], [b + 0.004, -back], [b, 0.003 - back], [b * 0.5, 0.012 - back], [0, -0.011],
  ];
}

function addGlass(bin: PartBin, r: Rect, z: number, at: Matrix4): void {
  const g = softBox(r.x1 - r.x0 + 0.004, r.y1 - r.y0 + 0.004, 0.02, 0);
  bin.add(TRIM.glass, g, at.clone().multiply(place((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z)), { castShadow: false });
}

function addGlazingBars(bin: PartBin, r: Rect, material: string, at: Matrix4): void {
  const [w, h] = [r.x1 - r.x0, r.y1 - r.y0];
  const cols = Math.max(2, Math.round(w / 0.3));
  const rows = Math.max(2, Math.round(h / 0.34));
  const [cx, cy] = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2];
  for (let i = 1; i < cols; i++)
    bin.add(material, softBox(0.022, h, 0.036, 0.006, 'y'), at.clone().multiply(place(r.x0 + (w * i) / cols, cy, SASH_STEP)));
  for (let j = 1; j < rows; j++)
    bin.add(material, softBox(w, 0.022, 0.0355, 0.006), at.clone().multiply(place(cx, r.y0 + (h * j) / rows, SASH_STEP)));
}

/** Rounded board indoors, and a sloping stone sill with a drip edge outdoors. */
function addSills(bin: PartBin, f: OpeningFrame, z: number, out: 1 | -1): void {
  const half = f.wallDepth / 2;
  const w = f.width / 2;
  const inside = place(0, f.y0, 0, out > 0 ? Math.PI : 0); // +z indoors
  const back = -out * z + FRAME_DEPTH / 2 - 0.004;
  const nose = half + 0.035;
  bin.add(TRIM.paint, mouldRun([[half, BOARD], [back, BOARD]], -w, w), inside);
  bin.add(
    TRIM.paint,
    mouldRun(
      [[half, 0], [nose - 0.006, 0], [nose, 0.006], [nose, BOARD - 0.006], [nose - 0.006, BOARD], [half, BOARD]],
      -w - 0.04, w + 0.04, { cap0: true, cap1: true },
    ),
    inside,
  );
  if (!f.outside) return;
  const outside = place(0, f.y0, 0, out > 0 ? 0 : Math.PI);
  const start = out * z + FRAME_DEPTH / 2 - 0.004;
  const lip = half + 0.045;
  bin.add(TRIM.stone, mouldRun([[half, 0.006], [start, 0.02]], -w, w), outside);
  bin.add(
    TRIM.stone,
    mouldRun(
      [[half, -0.045], [lip - 0.003, -0.045], [lip, -0.042], [lip, -0.004], [lip - 0.004, 0], [half, 0.006]],
      -w - 0.05, w + 0.05, { cap0: true, cap1: true },
    ),
    outside,
  );
}

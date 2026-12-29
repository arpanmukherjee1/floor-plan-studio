/**
 * Pure helpers to turn the 2D plan into 3D box pieces. Walls are split around their openings
 * into solid sub-boxes plus lintels (above) and sills (below) — no CSG, exports cleanly.
 */

export interface WallOpening {
  offset: number; // m along wall from start, opening center
  width: number;
  height: number;
  sillHeight: number;
}

/** A box piece of a wall in wall-local coordinates: along the wall, and vertical above floor. */
export interface WallBox {
  along0: number;
  along1: number;
  y0: number;
  y1: number;
}

const EPS = 1e-3;

export function splitWallIntoBoxes(
  length: number,
  height: number,
  openings: WallOpening[],
  extStart = 0,
  extEnd = 0,
): WallBox[] {
  const boxes: WallBox[] = [];
  const spans = openings
    .map((o) => ({
      o0: Math.max(0, o.offset - o.width / 2),
      o1: Math.min(length, o.offset + o.width / 2),
      sill: o.sillHeight,
      top: o.sillHeight + o.height,
    }))
    .filter((o) => o.o1 > o.o0)
    .sort((a, b) => a.o0 - b.o0);

  let cursor = -extStart;
  for (const op of spans) {
    if (op.o0 > cursor + EPS) boxes.push({ along0: cursor, along1: op.o0, y0: 0, y1: height });
    if (op.sill > EPS) boxes.push({ along0: op.o0, along1: op.o1, y0: 0, y1: Math.min(op.sill, height) });
    if (op.top < height - EPS) boxes.push({ along0: op.o0, along1: op.o1, y0: Math.min(op.top, height), y1: height });
    cursor = Math.max(cursor, op.o1);
  }
  if (cursor < length + extEnd - EPS) boxes.push({ along0: cursor, along1: length + extEnd, y0: 0, y1: height });
  return boxes;
}

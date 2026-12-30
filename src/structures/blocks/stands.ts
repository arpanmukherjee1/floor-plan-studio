import type { Id, Vec2 } from '../../types/model';
import type { NewMember, Storey } from '../layout';

/**
 * Spectator terraces: rows of steps rising away from what there is to see, with seats, frames under the taller ones
 * and an optional canopy. The front edge runs from `from` to `to`, clockwise round the pitch as seen on the plan;
 * the rows climb away from it (see `outward`).
 */

export interface StandSpec {
  from: Vec2;
  to: Vec2;
  rows: number;
  /** Depth of a row and height it gains, m. */
  going?: number;
  rise?: number;
  /** Height of the first row above the ground. */
  first?: number;
  seats?: boolean;
  seatColor?: Id;
  roof?: boolean;
  material?: Id;
}

const BLOCK = 18; // m of seats between gangways
const GANGWAY = 1.2;
export const SEAT_WIDTH = 0.5;

/** Unit vector from the front row to the back row. */
export function outward({ from, to }: Pick<StandSpec, 'from' | 'to'>): Vec2 {
  const l = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: (to.y - from.y) / l, y: -(to.x - from.x) / l };
}

export const standDepth = (s: Pick<StandSpec, 'rows' | 'going'>): number => s.rows * (s.going ?? 0.8);
export const standHeight = (s: Pick<StandSpec, 'rows' | 'rise' | 'first'>): number => (s.first ?? 0.4) + (s.rows - 1) * (s.rise ?? 0.4);

/** Seats a stand holds. */
export function standSeats(s: StandSpec): number {
  return blocks(Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y)).reduce((n, b) => n + Math.floor(b.width / SEAT_WIDTH) * s.rows, 0);
}

function blocks(length: number): { at: number; width: number }[] {
  const n = Math.max(1, Math.round(length / (BLOCK + GANGWAY)));
  const width = (length - (n - 1) * GANGWAY - 0.4) / n;
  const seats = Math.floor(width / SEAT_WIDTH) * SEAT_WIDTH;
  return Array.from({ length: n }, (_, i) => ({ at: 0.2 + i * (width + GANGWAY) + width / 2, width: seats }));
}

export function addStand(storey: Storey, s: StandSpec): void {
  const going = s.going ?? 0.8;
  const rise = s.rise ?? 0.4;
  const first = s.first ?? 0.4;
  const material = s.material ?? 'mat.concrete.cast';
  const length = Math.hypot(s.to.x - s.from.x, s.to.y - s.from.y);
  const along = { x: (s.to.x - s.from.x) / length, y: (s.to.y - s.from.y) / length };
  const out = outward(s);
  /** Point `a` along the front, `o` back from it, `h` up. */
  const p = (a: number, o: number, h: number) => ({ x: s.from.x + along.x * a + out.x * o, y: +h.toFixed(3), z: s.from.y + along.y * a + out.y * o });
  const add = (m: Omit<NewMember, 'auto'>) => void storey.members.push({ ...m, auto: true });

  const depth = standDepth(s);
  const solid = s.rows <= 5; // low stands are cast in one piece, taller ones stand on frames
  for (let r = 0; r < s.rows; r++) {
    const top = first + r * rise;
    const thick = solid ? top + 0.05 : Math.min(top + 0.05, rise + 0.16);
    add({ kind: 'step', from: p(0, (r + 0.5) * going, top - thick / 2), to: p(length, (r + 0.5) * going, top - thick / 2), section: { shape: 'rect', w: going, d: thick }, materialId: material, label: `Row ${r + 1}` });
  }
  if (!solid) {
    const n = Math.max(1, Math.round(length / 7.5));
    const back = first + (s.rows - 1) * rise;
    for (let i = 0; i <= n; i++) {
      const a = 0.25 + (i / n) * (length - 0.5);
      add({ kind: 'beam', from: p(a, going * 0.6, Math.max(0.1, first - 0.42)), to: p(a, depth - 0.2, back - 0.42), section: { shape: 'rect', w: 0.35, d: 0.5 }, materialId: material, label: 'Raker' });
      add({ kind: 'column', from: p(a, depth - 0.3, -0.05), to: p(a, depth - 0.3, s.roof ? back + 5.2 : back - 0.2), section: { shape: 'rect', w: 0.4, d: 0.5 }, materialId: material, rotation: Math.atan2(out.y, out.x) - Math.PI / 2 });
      if (depth > 9) add({ kind: 'column', from: p(a, depth * 0.55, -0.05), to: p(a, depth * 0.55, first + (s.rows * 0.55 - 1) * rise - 0.3), section: { shape: 'rect', w: 0.35, d: 0.35 }, materialId: material, rotation: Math.atan2(out.y, out.x) - Math.PI / 2 });
      add({ kind: 'footing', from: p(a, depth - 0.3, -1.4), to: p(a, depth - 0.3, -0.3), section: { shape: 'rect', w: 1.6, d: 1.6 }, materialId: material });
      if (s.roof) add({ kind: 'beam', from: p(a, depth + 0.1, back + 5), to: p(a, Math.max(0.5, depth * 0.12), back + 6.4), section: { shape: 'I', w: 0.25, d: 0.6 }, materialId: 'mat.steel.white', label: 'Cantilever' });
    }
    // wall behind the last row, and its rail
    add({ kind: 'beam', from: p(0, depth - 0.06, back + 0.5), to: p(length, depth - 0.06, back + 0.5), section: { shape: 'rect', w: 0.12, d: 1.1 }, materialId: material, label: 'Parapet' });
  }
  if (s.roof && !solid) {
    const back = first + (s.rows - 1) * rise;
    const front = Math.max(0.5, depth * 0.12);
    const sheets = Math.max(3, Math.round((depth - front) / 2.4));
    const run = (depth + 0.3 - front) / sheets;
    for (let i = 0; i < sheets; i++) {
      const o = depth + 0.3 - (i + 0.5) * run;
      const h = back + 5.36 + ((depth + 0.3 - o) / (depth - front)) * 1.4;
      // one long sheet per strip, tilted with the beams
      add({ kind: 'beam', from: p(0, o, h), to: p(length, o, h), section: { shape: 'rect', w: Math.hypot(run, (run / (depth - front)) * 1.4) + 0.02, d: 0.05 }, materialId: 'mat.sheet.white', rotation: Math.atan2(1.4, depth - front), label: 'Canopy' });
    }
  }
  if (s.seats !== false) {
    // seats look back down at the front edge
    const turn = Math.atan2(out.x, -out.y);
    for (const b of blocks(length)) {
      const c = p(b.at, depth / 2, first);
      storey.items.push({
        id: 'sport.seats', x: c.x, y: c.z, z: first, turn,
        params: { width: +b.width.toFixed(2), depth: +depth.toFixed(2), rise, rows: s.rows },
        materials: s.seatColor ? { body: s.seatColor } : undefined,
      });
    }
  }
}

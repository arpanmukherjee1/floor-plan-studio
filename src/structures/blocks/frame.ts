import type { Id, Vec3 } from '../../types/model';
import type { NewMember, Storey } from '../layout';

/**
 * Structural frame of a hall: a row of identical frames along x, tied together by purlins, rails and bracing.
 * Members lie inside the cladding. Heights are above the storey's floor; footings end below it.
 */

export interface FrameSpec {
  /** Clear box between the outer walls' inner faces, centred on the origin. */
  length: number;
  width: number;
  /** Largest distance between frames. */
  bay: number;
  /** Underside of the roof surface at height y across the building (0 = middle). */
  roofAt: (y: number) => number;
  /** portal: columns and sloping rafters · truss: parallel-chord girders · post: columns with beams on every row */
  kind: 'portal' | 'truss' | 'post';
  /** Rows of columns inside the hall, beside those at the walls. */
  innerRows?: number;
  steel: Id;
  secondary?: Id;
  purlins?: boolean;
  /** Rails that carry wall cladding. */
  rails?: boolean;
  bracing?: boolean;
  footings?: boolean;
  /** Round or square posts instead of I-sections. */
  section?: 'I' | 'round' | 'rect';
}

const v = (x: number, y: number, z: number): Vec3 => ({ x, y: +y.toFixed(3), z });
/** Section sizes steelwork comes in, m. */
const round = (d: number) => Math.max(0.1, Math.round(d * 20) / 20);

/** Where frames stand along the building. */
export function framePositions(length: number, bay: number, margin: number): number[] {
  const l = length - 2 * margin;
  const n = Math.max(1, Math.ceil(l / bay - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => -l / 2 + (i / n) * l);
}

export function addFrame(storey: Storey, f: FrameSpec): void {
  const add = (m: Omit<NewMember, 'auto'>) => void storey.members.push({ ...m, auto: true });
  const shape = f.section ?? 'I';
  const rows = (f.innerRows ?? 0) + 2;
  const spanLength = f.width / (rows - 1);
  const secondary = f.secondary ?? f.steel;

  const purlin = f.purlins === false ? 0 : 0.18;
  const columnD = round(Math.max(f.roofAt(f.width / 2) / 24, spanLength / 60, 0.15));
  const columnW = shape === 'I' ? round(columnD * 0.6) : columnD;
  const inset = columnD / 2 + (f.rails ? 0.16 : 0.02);
  const beamD = f.kind === 'truss' ? Math.max(0.6, spanLength / 16) : round(Math.max(0.2, spanLength / (f.kind === 'portal' ? 50 : 24)));
  const beamW = shape === 'rect' ? columnW : round(Math.max(0.1, beamD * (f.kind === 'truss' ? 0.16 : 0.4)));

  const ys = Array.from({ length: rows }, (_, i) => -f.width / 2 + inset + (i / (rows - 1)) * (f.width - 2 * inset));
  const xs = framePositions(f.length, f.bay, columnW / 2 + (f.rails ? 0.16 : 0.02));
  /** Centre line of the main beams. */
  const beamAt = (y: number) => f.roofAt(y) - purlin - beamD / 2 - 0.02;
  const lowest = Math.min(...ys.map(beamAt)); // trusses and beams are level

  xs.forEach((x, i) => {
    ys.forEach((y, k) => {
      const top = f.kind === 'portal' ? beamAt(y) + beamD / 2 : lowest + (f.kind === 'truss' ? beamD / 2 : -beamD / 2);
      // columns turn their strong axis across the building
      add({ kind: 'column', from: v(x, 0, y), to: v(x, top, y), section: { shape, w: columnW, d: columnD }, materialId: f.steel, label: `${String.fromCharCode(65 + k)}${i + 1}` });
      if (f.footings !== false) {
        const pad = round(Math.max(0.8, spanLength / 12));
        add({ kind: 'footing', from: v(x, -1.2, y), to: v(x, -0.25, y), section: { shape: 'rect', w: pad, d: pad }, materialId: 'mat.concrete.cast' });
      }
    });
    for (let k = 0; k + 1 < ys.length; k++) {
      const [a, b] = [ys[k], ys[k + 1]];
      if (f.kind === 'portal') {
        const ridge = a < 0 && b > 0 && beamAt(0) > beamAt(a) + 0.01 ? [a, 0, b] : [a, b];
        for (let j = 0; j + 1 < ridge.length; j++)
          add({ kind: 'beam', from: v(x, beamAt(ridge[j]), ridge[j]), to: v(x, beamAt(ridge[j + 1]), ridge[j + 1]), section: { shape, w: beamW, d: beamD }, materialId: f.steel, label: 'Rafter' });
      } else {
        const truss = f.kind === 'truss';
        add({ kind: truss ? 'truss' : 'beam', from: v(x, lowest, a), to: v(x, lowest, b), section: { shape: truss ? 'truss' : shape, w: beamW, d: beamD }, materialId: f.steel, label: truss ? 'Truss' : 'Beam' });
      }
    }
  });

  const [x0, x1] = [xs[0], xs[xs.length - 1]];
  if (f.kind !== 'portal') {
    // girders along the building tie the frames
    for (const y of ys) add({ kind: 'beam', from: v(x0, lowest + beamD / 2 - 0.1, y), to: v(x1, lowest + beamD / 2 - 0.1, y), section: { shape, w: 0.1, d: 0.2 }, materialId: f.steel, label: 'Tie beam' });
  }
  if (purlin) {
    const n = Math.max(2, Math.round(f.width / 2.2));
    for (let i = 0; i <= n; i++) {
      const y = ys[0] + (i / n) * (ys[rows - 1] - ys[0]);
      const h = (f.kind === 'portal' ? f.roofAt(y) : lowest + beamD / 2 + purlin + 0.02) - purlin / 2 - 0.02;
      add({ kind: 'purlin', from: v(x0, h, y), to: v(x1, h, y), section: { shape: 'rect', w: 0.07, d: purlin }, materialId: secondary });
    }
  }
  if (f.rails) {
    const eaves = f.roofAt(f.width / 2) - 0.4;
    const n = Math.max(2, Math.round(eaves / 2));
    for (let i = 1; i <= n; i++) {
      const h = (i / n) * eaves;
      if (h < 5.4 && h < eaves - 1) continue; // doors and windows come up to here
      for (const s of [-1, 1]) add({ kind: 'purlin', from: v(x0, h, s * (f.width / 2 - 0.08)), to: v(x1, h, s * (f.width / 2 - 0.08)), section: { shape: 'rect', w: 0.14, d: 0.07 }, materialId: secondary, label: 'Side rail' });
    }
  }
  if (f.bracing && xs.length > 2) {
    const rod = { shape: 'round' as const, w: 0.05, d: 0.05 };
    const last = xs.length - 1;
    for (const [p, q] of last > 3 ? [[0, 1], [last - 1, last]] : [[0, 1]]) {
      for (const y of [ys[0], ys[rows - 1]]) {
        const top = f.kind === 'portal' ? beamAt(y) : lowest;
        add({ kind: 'brace', from: v(xs[p], 0.2, y), to: v(xs[q], top, y), section: rod, materialId: secondary });
        add({ kind: 'brace', from: v(xs[q], 0.2, y), to: v(xs[p], top, y), section: rod, materialId: secondary });
      }
    }
  }
}

/** Clear height under the main beams of a frame, for racking and lamps. */
export function clearHeight(f: Pick<FrameSpec, 'kind' | 'width' | 'innerRows' | 'roofAt'>): number {
  const span = f.width / ((f.innerRows ?? 0) + 1);
  const depth = f.kind === 'truss' ? Math.max(0.6, span / 16) : round(Math.max(0.2, span / (f.kind === 'portal' ? 50 : 24)));
  return f.roofAt(f.width / 2) - 0.24 - depth;
}

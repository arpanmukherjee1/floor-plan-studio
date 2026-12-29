import { subtractSpans } from '../../geometry/wallFace';
import type { FaceSpan, Side } from '../../geometry/wallJoints';
import { mouldRun, type Section } from './moulding';
import { place, type PartBin } from './partBin';
import type { FittedOpening } from './wallShell';
import { TRIM } from './types';

/** Skirting and cornice along the room side of a wall, mitred at room corners and broken at doors. */

/** How far door casings (doors.ts) reach past the hole in the wall. Slightly less, so the skirting tucks in. */
const CASING_REACH = 0.044;

const SKIRTING: Section = [
  [0.014, 0], [0.014, 0.068], [0.0125, 0.076], [0.009, 0.081], [0.0075, 0.086], [0.0055, 0.09], [0, 0.091],
];

const CORNICE: Section = [
  [0, -0.09], [0.008, -0.09], [0.01, -0.08], [0.016, -0.06], [0.027, -0.04], [0.043, -0.025], [0.062, -0.017], [0.072, -0.015], [0.072, 0],
];

/** Runs are modelled facing +z; on the right face they are turned round, so ends and slopes swap. */
function addRun(bin: PartBin, side: Side, half: number, y: number, section: Section, x0: number, x1: number, span: FaceSpan): void {
  const at0 = Math.abs(x0 - span.a0) < 1e-6;
  const at1 = Math.abs(x1 - span.a1) < 1e-6;
  const s0 = at0 ? span.slope0 : 0;
  const s1 = at1 ? span.slope1 : 0;
  const free0 = !at0 || span.slope0 === 0;
  const free1 = !at1 || span.slope1 === 0;
  if (side === 'left') {
    bin.add(TRIM.paint, mouldRun(section, x0, x1, { slope0: s0, slope1: s1, cap0: free0, cap1: free1 }), place(0, y, half));
  } else {
    const g = mouldRun(section, -x1, -x0, { slope0: -s1, slope1: -s0, cap0: free1, cap1: free0 });
    bin.add(TRIM.paint, g, place(0, y, -half, Math.PI));
  }
}

export function addSkirting(bin: PartBin, side: Side, half: number, span: FaceSpan, fitted: FittedOpening[]): void {
  const gaps = fitted
    .filter((f) => f.hole.y0 < 0.1)
    .map((f): [number, number] => {
      const casing = f.opening.kind === 'door' ? CASING_REACH : 0;
      return [f.hole.x0 - casing, f.hole.x1 + casing];
    });
  for (const [x0, x1] of subtractSpans(span.a0, span.a1, gaps)) addRun(bin, side, half, 0, SKIRTING, x0, x1, span);
}

export function addCornice(bin: PartBin, side: Side, half: number, span: FaceSpan, ceiling: number): void {
  addRun(bin, side, half, ceiling - 0.005, CORNICE, span.a0, span.a1, span);
}

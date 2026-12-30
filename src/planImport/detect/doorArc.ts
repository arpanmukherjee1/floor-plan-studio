import type { Ink } from './ink';

/** Looks for the quarter circle a door leaf sweeps, beside a gap in a horizontal wall. */

export interface Swing {
  /** Hinge at the far end of the gap (else at its start); null = a pair of doors. */
  hingeAtEnd: boolean | null;
  /** Opens towards larger y. */
  down: boolean;
  score: number;
}

export function findSwing(ink: Ink, gap: { from: number; to: number; top: number; bottom: number }, tolerance: number): Swing | null {
  const width = gap.to - gap.from;
  let best: Swing | null = null;
  const consider = (s: Swing) => {
    if (s.score > (best?.score ?? 0.72)) best = s;
  };
  for (const down of [true, false]) {
    const face = down ? gap.bottom : gap.top;
    const levels = [face, (gap.top + gap.bottom) / 2, down ? gap.top : gap.bottom];
    const single = (hingeAtEnd: boolean, radius: number) =>
      Math.max(...levels.map((y) => arcScore(ink, hingeAtEnd ? gap.to : gap.from, y, hingeAtEnd ? -1 : 1, down ? 1 : -1, radius, tolerance)));
    for (const hingeAtEnd of [false, true])
      for (const k of [1, 0.95, 0.9, 1.05, 0.85]) consider({ hingeAtEnd, down, score: single(hingeAtEnd, width * k) - Math.abs(1 - k) * 0.2 });
    for (const k of [0.5, 0.46]) consider({ hingeAtEnd: null, down, score: Math.min(single(false, width * k), single(true, width * k)) - 0.02 });
  }
  return best;
}

/** Share of the quarter circle that is drawn, less what is drawn everywhere around it. */
function arcScore({ width: w, height: h, data }: Ink, cx: number, cy: number, sx: number, sy: number, radius: number, tolerance: number): number {
  const steps = 24;
  let on = 0;
  let inside = 0;
  const inkAt = (x: number, y: number) => {
    const [i, j] = [Math.round(x - 0.5), Math.round(y - 0.5)];
    return i >= 0 && j >= 0 && i < w && j < h && data[j * w + i] === 1;
  };
  for (let i = 0; i < steps; i++) {
    const a = ((10 + (70 * i) / (steps - 1)) * Math.PI) / 180;
    const [dx, dy] = [Math.cos(a) * sx, Math.sin(a) * sy];
    for (let r = -tolerance; r <= tolerance; r += 0.7)
      if (inkAt(cx + dx * (radius + r), cy + dy * (radius + r))) {
        on++;
        break;
      }
    for (let r = -tolerance; r <= tolerance; r += 0.7)
      if (inkAt(cx + dx * (radius * 0.75 + r), cy + dy * (radius * 0.75 + r))) {
        inside++;
        break;
      }
  }
  return (on - Math.max(0, inside - steps * 0.25)) / steps;
}

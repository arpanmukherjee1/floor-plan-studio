import type { Ink } from './ink';

/** Straight horizontal pieces of ink: thin lines and solid walls alike. Edges in pixels, `to` and `bottom` exclusive. */
export interface Bar {
  from: number;
  to: number;
  top: number;
  bottom: number;
}

export const length = (b: { from: number; to: number }) => b.to - b.from;
export const thickness = (b: { top: number; bottom: number }) => b.bottom - b.top;
export const middle = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
export const overlap = (a: { from: number; to: number }, b: { from: number; to: number }) => Math.min(a.to, b.to) - Math.max(a.from, b.from);

interface Strip {
  from: number;
  last: number;
  n: number;
  top: number;
  bottom: number;
  /** Edges lately: a slightly crooked line may drift. */
  nowTop: number;
  nowBottom: number;
}

/** `minLength`: shortest run of ink that counts. `maxThickness`: anything fatter runs the other way. */
export function findBars(ink: Ink, minLength: number, maxThickness: number): Bar[] {
  const { width: w, height: h } = ink;
  const long = longRuns(ink, minLength);
  const out: Bar[] = [];
  let live: Strip[] = [];
  for (let x = 0; x <= w; x++) {
    const next: Strip[] = [];
    if (x < w) {
      for (let y = 0; y < h; y++) {
        if (!long[y * w + x]) continue;
        const top = y;
        while (y < h && long[y * w + x]) y++;
        if (y - top > maxThickness) continue;
        const reach = Math.max(1.3, Math.min(3, (y - top) * 0.15));
        let best = -1;
        let off = Infinity;
        for (let i = 0; i < live.length; i++) {
          const s = live[i];
          const d = Math.max(Math.abs(s.nowTop - top), Math.abs(s.nowBottom - y));
          if (d <= reach && d < off) [best, off] = [i, d];
        }
        const s: Strip = best >= 0 ? live.splice(best, 1)[0] : { from: x, last: x, n: 0, top: 0, bottom: 0, nowTop: top, nowBottom: y };
        s.last = x;
        s.n++;
        s.top += top;
        s.bottom += y;
        s.nowTop += (top - s.nowTop) * 0.2;
        s.nowBottom += (y - s.nowBottom) * 0.2;
        next.push(s);
      }
    }
    for (const s of live) {
      if (x < w && x - s.last <= 3) next.push(s);
      else if (s.last + 1 - s.from >= minLength * 0.6) out.push({ from: s.from, to: s.last + 1, top: s.top / s.n, bottom: s.bottom / s.n });
    }
    live = next;
  }
  return joinBars(out, Math.max(4, minLength));
}

function longRuns({ width: w, height: h, data }: Ink, minLength: number): Uint8Array {
  const out = new Uint8Array(data.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let from = -1;
    let last = -2;
    for (let x = 0; x <= w; x++) {
      if (x < w && data[row + x]) {
        if (from < 0 || x - last > 2) {
          if (from >= 0 && last + 1 - from >= minLength) out.fill(1, row + from, row + last + 1);
          from = x;
        }
        last = x;
      }
    }
    if (from >= 0 && last + 1 - from >= minLength) out.fill(1, row + from, row + last + 1);
  }
  return out;
}

/** Pieces of one line that a crossing or a speck of dirt has cut. */
function joinBars(bars: Bar[], gap: number): Bar[] {
  const out: Bar[] = [];
  let open: Bar[] = []; // those a later piece may still continue
  for (const b of bars.sort((p, q) => p.from - q.from)) {
    const reach = Math.max(1.5, Math.min(3, thickness(b) * 0.15));
    if (open.length > 200) open = open.filter((o) => b.from - o.to <= gap);
    const host = open.find((o) => b.from - o.to <= gap && b.from >= o.to - 2 && Math.abs(o.top - b.top) <= reach && Math.abs(o.bottom - b.bottom) <= reach);
    if (!host) {
      const fresh = { ...b };
      out.push(fresh);
      open.push(fresh);
      continue;
    }
    const [p, q] = [length(host), length(b)];
    host.top = (host.top * p + b.top * q) / (p + q);
    host.bottom = (host.bottom * p + b.bottom * q) / (p + q);
    host.to = Math.max(host.to, b.to);
  }
  return out;
}

/** Middle value, longer pieces counting more. */
export function weightedMedian(list: { value: number; weight: number }[]): number {
  const sorted = [...list].sort((a, b) => a.value - b.value);
  let left = sorted.reduce((s, x) => s + x.weight, 0) / 2;
  for (const x of sorted) if ((left -= x.weight) <= 0) return x.value;
  return sorted.at(-1)?.value ?? 0;
}

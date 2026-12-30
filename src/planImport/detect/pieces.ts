import { length, middle, overlap, thickness, weightedMedian, type Bar } from './bars';

/** Sorts bars into pieces of wall: solid ones, and pairs of parallel lines with little or a hatch between them. */

export interface Piece extends Bar {
  style: 'solid' | 'hollow' | 'line';
}

export interface Sizes {
  /** Thickness of thin lines. */
  line: number;
  /** Usual wall thickness. */
  wall: number;
  style: 'solid' | 'hollow' | 'line';
}

/** What the lines and walls of this drawing look like; `bars` of both directions, `page` = its longer side. */
export function measureStyle(horizontal: Bar[], vertical: Bar[], page: number): Sizes {
  const bars = [...horizontal, ...vertical];
  const byLength = (list: Bar[]) => list.map((b) => ({ value: thickness(b), weight: length(b) }));
  const thin = bars.filter((b) => length(b) > 12 * thickness(b) && thickness(b) < page * 0.004 + 2);
  const line = Math.max(1, thin.length ? weightedMedian(byLength(thin)) : 1);
  const solids = bars.filter((b) => thickness(b) >= Math.max(3.4, line * 2.2) && thickness(b) < page * 0.05 && length(b) > 2.5 * thickness(b));
  const solidLength = solids.reduce((s, b) => s + length(b), 0);
  const lines = [horizontal, vertical].map((list) => list.filter((b) => thickness(b) < Math.max(3.4, line * 2.2) && length(b) > page * 0.025));
  const pairs = lines.flatMap((list) => nearestPairs(list, line, page * 0.045));
  const hollowLength = pairs.reduce((s, p) => s + p.weight, 0);
  if (solidLength > page * 1.1 && solidLength > hollowLength * 0.4) return { line, wall: weightedMedian(byLength(solids)), style: 'solid' };
  if (hollowLength > page * 1.1) return { line, wall: peak(pairs), style: 'hollow' };
  if (solidLength > page * 0.5) return { line, wall: weightedMedian(byLength(solids)), style: 'solid' };
  return { line, wall: page * 0.012, style: 'line' };
}

function nearestPairs(lines: Bar[], line: number, limit: number): { value: number; weight: number }[] {
  const out: { value: number; weight: number }[] = [];
  for (const a of lines) {
    let near: { value: number; weight: number } | null = null;
    for (const b of lines) {
      const value = b.bottom - a.top;
      const weight = overlap(a, b);
      if (middle(b) <= middle(a) || value < line * 3 || value > limit || weight < length(a) * 0.4) continue;
      if (!near || value < near.value) near = { value, weight };
    }
    if (near) out.push(near);
  }
  return out;
}

/** Most common distance: walls of a drawing come in a few thicknesses, furniture in many sizes. */
function peak(list: { value: number; weight: number }[]): number {
  let best = 0;
  let at = 0;
  for (const p of list) {
    const near = list.filter((q) => Math.abs(q.value - p.value) < Math.max(1.5, p.value * 0.1));
    const weight = near.reduce((s, q) => s + q.weight, 0);
    if (weight > best) [best, at] = [weight, weightedMedian(near)];
  }
  return at;
}

export function solidPieces(bars: Bar[], sizes: Sizes, min: number, max: number): Piece[] {
  const least = Math.max(min, sizes.line * 1.9, 3, sizes.wall * 0.22);
  return bars.filter((b) => thickness(b) >= least && thickness(b) <= max).map((b) => ({ ...b, style: 'solid' as const }));
}

export function thinLines(bars: Bar[], sizes: Sizes, min: number): Bar[] {
  const most = Math.max(sizes.line * 1.9, 3, min);
  return bars.filter((b) => thickness(b) < most);
}

const MOST_PAIRS = 2500; // only noise has more

/** Pairs of lines that are the two faces of one wall. The commonest distances win where lines could pair differently. */
export function hollowPieces(lines: Bar[], others: Bar[], min: number, max: number, minLength: number): Piece[] {
  const pairsOf = (list: Bar[]) => {
    const pairs: { a: Bar; b: Bar; from: number; to: number; span: number }[] = [];
    const long = list.filter((l) => length(l) >= minLength);
    for (const a of long)
      for (const b of long) {
        const span = b.bottom - a.top;
        if (middle(b) <= middle(a) || span < min || span > max || overlap(a, b) < minLength) continue;
        pairs.push({ a, b, span, from: Math.max(a.from, b.from), to: Math.min(a.to, b.to) });
      }
    return pairs.length > MOST_PAIRS ? pairs.sort((p, q) => length(q) - length(p)).slice(0, MOST_PAIRS) : pairs;
  };
  const pairs = pairsOf(lines);
  const all = [...pairs, ...pairsOf(others)];
  const total = all.reduce((s, p) => s + length(p), 0) || 1;
  const support = (span: number) => all.reduce((s, p) => s + (Math.abs(p.span - span) < Math.max(1.6, span * 0.08) ? length(p) : 0), 0) / total;
  const ranked = pairs.map((p) => ({ ...p, common: support(p.span) })).filter((p) => p.common > 0.04 || length(p) > minLength * 8);
  // between equals the wider one: it is the whole wall, the narrower one a layer of it
  ranked.sort((p, q) => length(q) * q.common * (1 + q.span / max) - length(p) * p.common * (1 + p.span / max));
  const taken: Bar[] = [];
  const out: Piece[] = [];
  for (const p of ranked) {
    let free: { from: number; to: number }[] = [{ from: p.from, to: p.to }];
    for (const t of taken) {
      if (t.bottom <= p.a.top || t.top >= p.b.bottom) continue;
      free = free.flatMap((f) => (overlap(f, t) <= 0 ? [f] : [{ from: f.from, to: Math.min(f.to, t.from) }, { from: Math.max(f.from, t.to), to: f.to }].filter((x) => length(x) >= minLength)));
    }
    for (const f of free) {
      const piece: Piece = { ...f, top: p.a.top, bottom: p.b.bottom, style: 'hollow' };
      out.push(piece);
      taken.push(piece);
    }
  }
  return out;
}

/** Rows of evenly spaced lines of one length: a flight of stairs. Returns the lines as well, so they are not taken for walls. */
export function findStairs(lines: Bar[], metre: number): { flights: Bar[]; used: Set<Bar> } {
  const used = new Set<Bar>();
  const flights: Bar[] = [];
  const treads = lines.filter((l) => length(l) > 0.55 * metre && length(l) < 3 * metre).sort((a, b) => a.top - b.top);
  for (const first of treads) {
    if (used.has(first)) continue;
    const near = Math.max(4, length(first) * 0.08);
    const row = treads.filter((t) => !used.has(t) && t.top >= first.top && Math.abs(t.from - first.from) < near && Math.abs(t.to - first.to) < near);
    for (let i = 1; i < row.length; i++) {
      const step = row[i].top - first.top;
      if (step < 0.13 * metre || step > 0.45 * metre) continue;
      const run = [first];
      for (const t of row) if (Math.abs(t.top - run.at(-1)!.top - step) < Math.max(1.6, step * 0.12)) run.push(t);
      if (run.length < 5) continue;
      run.forEach((t) => used.add(t));
      flights.push({ from: first.from, to: first.to, top: first.top, bottom: run.at(-1)!.bottom });
      break;
    }
  }
  return { flights, used };
}

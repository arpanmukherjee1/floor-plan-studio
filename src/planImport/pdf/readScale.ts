import type { PageText, PlanScale, Primitive } from '../types';

/** Works out metres per pixel from what is written on a drawing: dimensions and "1:100". */

type Unit = 'mm' | 'cm' | 'm' | 'ft';
const METRES: Record<Unit, number> = { mm: 0.001, cm: 0.01, m: 1, ft: 0.3048 };
const POINT = 0.0254 / 72;

/** A written length. `unit` is missing for a bare whole number, which may be mm or cm. */
export function readLength(text: string): { value: number; unit?: Unit } | null {
  const s = text.trim().replace(/[’′]/g, "'").replace(/[”″]|''/g, '"');
  const feet = s.match(/^(\d{1,3})\s*'\s*-?\s*(?:(\d{1,2})(?:[\s-]+(\d{1,2})\/(\d{1,2}))?\s*")?$/);
  if (feet) return { value: Number(feet[1]) + (Number(feet[2] ?? 0) + (feet[3] ? Number(feet[3]) / Number(feet[4]) : 0)) / 12, unit: 'ft' };
  const plain = s.match(/^(\d{1,3}(?:[ .,]\d{3}(?=\s*mm))|\d{1,5})(?:[.,](\d{1,3}))?\s*(mm|cm|m)?$/i);
  if (!plain) return null;
  const value = Number(`${plain[1].replace(/[ .,]/g, '')}.${plain[2] ?? 0}`);
  if (!value) return null;
  const unit = plain[3]?.toLowerCase() as Unit | undefined;
  return { value, unit: unit ?? (plain[2] ? 'm' : undefined) };
}

export function readPrintedRatio(texts: PageText[]): { ratio: number; sheet?: string; sure: boolean } | null {
  const found = texts.flatMap((t) => {
    const m = t.text.match(/(?:^|[^\d:])1\s*[:/]\s*(\d{2,4})(?!\d|\s*[:/])/);
    const ratio = m ? Number(m[1]) : 0;
    return ratio >= 10 && ratio <= 2000 ? [{ ratio, sheet: t.text.match(/\bA[0-4]\b/)?.[0] ?? texts.map((x) => x.text.match(/^@?\s*(A[0-4])$/)?.[1]).find(Boolean) }] : [];
  });
  if (!found.length) return null;
  const count = (r: number) => found.filter((f) => f.ratio === r).length;
  const best = found.reduce((a, b) => (count(b.ratio) > count(a.ratio) ? b : a));
  return { ...best, sure: count(best.ratio) === found.length };
}

const SHEETS: Record<string, number> = { A0: 1189, A1: 841, A2: 594, A3: 420, A4: 297 };

export function readScale(texts: PageText[], prims: Primitive[], page: { width: number; height: number; pixelsPerPoint: number }): PlanScale | null {
  const written = fromDimensions(texts, prims);
  const printed = readPrintedRatio(texts);
  const longest = (Math.max(page.width, page.height) / page.pixelsPerPoint) * POINT * 1000; // mm
  // "1:100 @ A1" on a file saved as A3
  const resized = printed?.sheet ? SHEETS[printed.sheet] / longest : 1;
  const fromRatio = printed && (printed.ratio * POINT * (Math.abs(resized - 1) > 0.02 ? resized : 1)) / page.pixelsPerPoint;
  if (written) {
    const agrees = fromRatio && Math.abs(fromRatio / written.metresPerPixel - 1) < 0.025;
    const count = `${written.count} written ${written.count === 1 ? 'length' : 'lengths'}`;
    if (agrees) return { metresPerPixel: written.metresPerPixel, source: 'dimensions', trusted: true, reason: `From ${count}, and it matches the printed scale 1:${printed!.ratio}` };
    if (written.count >= 2) return { metresPerPixel: written.metresPerPixel, source: 'dimensions', trusted: written.count >= 3 || written.values >= 2, reason: `From ${count} on the drawing` };
  }
  if (!fromRatio) return null;
  const standard = Object.values(SHEETS).some((s) => Math.abs(s / longest - 1) < 0.01) || [431.8, 279.4, 355.6, 609.6, 914.4, 1066.8].some((s) => Math.abs(s / longest - 1) < 0.01);
  return { metresPerPixel: fromRatio, source: 'printed', trusted: standard && printed!.sure, reason: `From the printed scale 1:${printed!.ratio}` };
}

interface Segment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function fromDimensions(texts: PageText[], prims: Primitive[]): { metresPerPixel: number; count: number; values: number } | null {
  const lengths = texts.flatMap((t) => {
    const read = readLength(t.text);
    return read ? [{ t, ...read }] : [];
  });
  if (!lengths.length) return null;
  const segments: Segment[] = [];
  for (const p of prims) {
    if (p.kind !== 'line' || p.points.length > 12) continue;
    const n = p.points.length / 2;
    for (let i = 0; i + 1 < n; i++) segments.push({ x0: p.points[i * 2], y0: p.points[i * 2 + 1], x1: p.points[i * 2 + 2], y1: p.points[i * 2 + 3] });
  }
  const spans = lengths.slice(0, 150).map((l) => spansAt(l.t, segments));
  let best: { metresPerPixel: number; count: number; values: number } | null = null;
  for (const bare of ['mm', 'cm'] as const) {
    const votes = lengths.flatMap((l, i) => (spans[i] ?? []).map((s) => ({ i, value: l.value, k: (l.value * METRES[l.unit ?? bare]) / s }))).filter((v) => v.k > 0.0005 && v.k < 0.3);
    votes.sort((a, b) => a.k - b.k);
    let from = 0;
    for (let to = 0; to < votes.length; to++) {
      while (votes[to].k / votes[from].k > 1.025) from++;
      const near = votes.slice(from, to + 1);
      const count = new Set(near.map((v) => v.i)).size;
      const values = new Set(near.map((v) => v.value)).size;
      if (count * 2 + values > (best ? best.count * 2 + best.values : 0)) best = { count, values, metresPerPixel: near[near.length >> 1].k };
    }
  }
  return best;
}

/** Lengths, in pixels, that a dimension text could be about: between two marks on the line beside it, with the text in the middle. */
function spansAt(t: PageText, segments: Segment[]): number[] {
  const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
  const along = (x: number, y: number) => (x - t.at.x) * c + (y - t.at.y) * s;
  const off = (x: number, y: number) => -(x - t.at.x) * s + (y - t.at.y) * c;
  const local = segments.map((g) => ({ a: along(g.x0, g.y0), b: along(g.x1, g.y1), p: off(g.x0, g.y0), q: off(g.x1, g.y1) }));
  const beside = local
    .filter((g) => Math.abs(g.p - g.q) < 0.6 && Math.abs(g.p) < t.height * 2 && Math.abs(g.a - g.b) > t.height * 0.5)
    .map((g) => ({ from: Math.min(g.a, g.b), to: Math.max(g.a, g.b), p: g.p }));
  const out = new Set<number>();
  for (const level of new Set(beside.map((g) => Math.round(g.p)))) {
    // one line, perhaps broken by its text
    let line: { from: number; to: number } | null = null;
    const pieces = beside.filter((g) => Math.abs(g.p - level) < 1).sort((a, b) => a.from - b.from);
    for (const g of pieces) {
      if (line && g.from - line.to < Math.max(2, line.to < 0 && g.from > 0 ? t.width * 2 : 0)) line.to = Math.max(line.to, g.to);
      else if (!line || line.to < 0) line = { ...g };
    }
    if (!line || line.from > 0 || line.to < 0) continue;
    const stops = [line.from, line.to];
    for (const g of local) {
      if (Math.abs(g.p - g.q) < 0.6 || Math.min(g.p, g.q) > level + 1 || Math.max(g.p, g.q) < level - 1) continue;
      const at = g.a + ((level - g.p) / (g.q - g.p)) * (g.b - g.a);
      if (at > line.from - 1 && at < line.to + 1) stops.push(at);
    }
    const near = (list: number[]) => [...new Set(list.map((v) => Math.round(v * 4) / 4))].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 8);
    for (const a of near(stops.filter((v) => v < 0)))
      for (const b of near(stops.filter((v) => v > 0))) {
        const l = b - a;
        if (Math.abs(a + b) / 2 < Math.max(2, l * 0.04) && l > t.height) out.add(l);
      }
  }
  return [...out];
}

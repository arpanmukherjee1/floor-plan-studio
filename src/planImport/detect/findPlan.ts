import type { FoundOpening, FoundPlan, FoundWall } from '../types';
import { findBars, length, middle, overlap, thickness, weightedMedian, type Bar } from './bars';
import { findSwing } from './doorArc';
import { closeGaps, transpose, type Ink } from './ink';
import { findStairs, hollowPieces, measureStyle, solidPieces, thinLines, type Piece, type Sizes } from './pieces';

/**
 * Walls, doors and windows of a straightened drawing. Works on horizontal walls; vertical ones are done on the
 * transposed picture. Sizes in the code are in metres times `metre` (pixels per metre, a guess when not known).
 */

interface Run extends Bar {
  style: Piece['style'];
  openings: FoundOpening[];
  /** Length actually drawn as wall. */
  drawn: number;
}

interface Side {
  ink: Ink;
  bars: Bar[];
  lines: Bar[];
  runs: Run[];
}

const TYPICAL_WALL = 0.17;
const TYPICAL_DOOR = 0.82;

export interface Detection {
  plan: FoundPlan;
  /** Pixels per metre judged from door widths or wall thickness. */
  guess: { metre: number; from: 'doors' | 'walls' };
}

export function findPlan(ink: Ink, knownMetre?: number, angle = 0): Detection {
  if (!isDrawing(ink)) return { plan: { width: ink.width, height: ink.height, angle, walls: [], stairs: [] }, guess: { metre: knownMetre ?? Math.max(ink.width, ink.height) / 14, from: 'walls' } };
  const first = findIn(ink, knownMetre, angle);
  if (joined(first.plan.walls) > 0.8) return first;
  const second = findIn(closeGaps(ink), knownMetre, angle); // a fine hatch, perhaps
  const worth = (d: Detection) => makesSense(d.plan.walls, d.guess.metre);
  return worth(second) > worth(first) ? second : first;
}

/** Drawings are mostly paper, with an edge every 25 pixels at the most. Snapshots of other things and noise are not. */
function isDrawing({ data }: Ink): boolean {
  let [dark, edges] = [0, 0];
  for (let i = 1; i < data.length; i++) {
    if (data[i]) dark++;
    if (!data[i] !== !data[i - 1]) edges++;
  }
  return dark < data.length * 0.45 && edges < data.length * 0.1;
}

function findIn(ink: Ink, knownMetre: number | undefined, angle: number): Detection {
  // a building measures some 14 m, however large the sheet around it is
  const page = Math.min(Math.max(ink.width, ink.height), knownMetre ? 14 * knownMetre : Infinity);
  const turned = transpose(ink);
  const shortest = Math.max(5, Math.round(knownMetre ? knownMetre * 0.06 : page * 0.004));
  const thickest = page * 0.06;
  const bars = [ink, turned].map((i) => longest(findBars(i, shortest, thickest), 2500)); // noise has more, no plan does
  const sizes = measureStyle(bars[0], bars[1], page);
  const both = [ink, turned];
  if (knownMetre) return done(attempt(both, bars, sizes, knownMetre), knownMetre, 'walls');
  // walls are 7 to 40 cm thick, so try a few sizes and keep the one under which most falls into place
  const tries = [1, 0.55, 1.6].map((k) => {
    const metre = (k * sizes.wall) / TYPICAL_WALL;
    const found = attempt(both, bars, sizes, metre);
    return { found, metre, sense: makesSense(found.walls, metre) * (k === 1 ? 1.15 : 1) };
  });
  const best = tries.reduce((a, b) => (b.sense > a.sense ? b : a));
  const doors = best.found.walls.flatMap((w) => w.openings).filter((o) => o.kind === 'door' && o.confidence > 0.8);
  const width = weightedMedian(doors.map((o) => ({ value: o.to - o.from, weight: 1 })));
  if (!width) return done(best.found, best.metre, 'walls');
  const better = width / TYPICAL_DOOR;
  return done(Math.abs(better / best.metre - 1) > 0.12 ? attempt(both, bars, sizes, better) : best.found, better, 'doors');

  function done(found: Pick<FoundPlan, 'walls' | 'stairs'>, metre: number, from: 'doors' | 'walls'): Detection {
    return { plan: { width: ink.width, height: ink.height, angle, ...found }, guess: { metre, from } };
  }
}

const longest = <T extends Bar>(bars: T[], most: number): T[] => (bars.length > most ? [...bars].sort((a, b) => length(b) - length(a)).slice(0, most) : bars);

/** Doors of a usual width, and walls that end at other walls. */
function makesSense(walls: FoundWall[], metre: number): number {
  let sum = 1;
  for (const w of walls)
    for (const o of w.openings) {
      const width = (o.to - o.from) / metre;
      sum += o.kind === 'door' ? (width > 0.6 && width < 1.15 ? 2 : 0.3) : o.kind === 'window' ? 0.5 : 0;
    }
  return sum * joined(walls);
}

/** Share of the wall ends that meet another wall. */
function joined(walls: FoundWall[]): number {
  const ends = walls.flatMap((w) => [w.start, w.end].map((p) => walls.some((v) => v !== w && onLine(p, v))));
  return ends.length ? ends.filter(Boolean).length / ends.length : 0;
}

const onLine = (p: { x: number; y: number }, w: FoundWall) =>
  p.x > Math.min(w.start.x, w.end.x) - 1 && p.x < Math.max(w.start.x, w.end.x) + 1 && p.y > Math.min(w.start.y, w.end.y) - 1 && p.y < Math.max(w.start.y, w.end.y) + 1;

function attempt(inks: Ink[], bars: Bar[][], sizes: Sizes, metre: number): Pick<FoundPlan, 'walls' | 'stairs'> {
  const [min, max] = [Math.max(3, 0.05 * metre), 0.56 * metre];
  const stairs: FoundPlan['stairs'] = [];
  const sides: Side[] = inks.map((ink, i) => {
    let lines = thinLines(bars[i], sizes, min);
    const { flights, used } = findStairs(lines, metre);
    if (used.size) lines = lines.filter((l) => !used.has(l));
    for (const f of flights) {
      const at = i ? { x: middle(f), y: (f.from + f.to) / 2 } : { x: (f.from + f.to) / 2, y: middle(f) };
      stairs.push({ at, across: length(f), run: thickness(f), vertical: i === 0 });
    }
    return { ink, bars: bars[i], lines, runs: [] };
  });
  const between = sides.map((s, i) => (sizes.style === 'line' ? [] : hollowPieces(s.lines, sides[1 - i].lines, min, max, 0.25 * metre)));
  sides.forEach((s, i) => {
    let pieces: Piece[] = solidPieces(s.bars, sizes, min, max);
    // the lines of a window may run together into a bar between the faces
    if (sizes.style === 'hollow') pieces = [...between[i], ...stubs(between[i], s.bars, metre), ...pieces.filter((p) => !between[i].some((q) => p.top > q.top + 1 && p.bottom < q.bottom - 1 && overlap(p, q) > length(p) * 0.6))];
    if (sizes.style === 'line') {
      const half = (0.05 * metre) | 0;
      pieces = s.lines.filter((l) => length(l) > 0.5 * metre).map((l) => ({ from: l.from, to: l.to, top: middle(l) - half, bottom: middle(l) + half, style: 'line' }));
    }
    s.runs = longest(intoRuns(pieces, metre), 300);
  });
  if (sizes.style === 'solid') sides.forEach((s, i) => s.runs.push(...glassWalls(between[i], s.runs, sides[1 - i].runs, metre)));
  sides.forEach((s, i) => (s.runs = bridgeGaps(s, sides[1 - i].runs, metre)));
  if (sizes.style === 'hollow') sides.forEach((s) => s.runs.forEach((r) => r.style === 'hollow' && windowsInHollowWall(r, s.bars, metre)));
  sides.forEach((s, i) => s.runs.forEach((r) => reachAcross(r, s, sides[1 - i].runs, metre)));
  const [a, b] = sides.map((s, i) => s.runs.filter((r) => !spur(r, s.runs, sides[1 - i].runs, metre)));
  lineUp(a, metre);
  lineUp(b, metre);
  meetAtCorners(a, b, metre);
  const kept = mainStructure(a, b, metre, inks[0]);
  return { walls: kept.flatMap((runs, i) => runs.map((r) => toWall(r, i === 1, metre, sizes.line))), stairs };
}

/** Short bits of a hollow wall, such as the nib between a door and a corner: too short to be trusted unless in line with more. */
function stubs(walls: Piece[], bars: Bar[], metre: number): Piece[] {
  const out: Piece[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 1.6;
  for (const w of walls) {
    if (length(w) < 0.4 * metre) continue;
    const tops = bars.filter((b) => near(b.top, w.top) && length(b) < 0.4 * metre && thickness(b) < thickness(w) / 2);
    const bottoms = bars.filter((b) => near(b.bottom, w.bottom) && length(b) < 0.4 * metre && thickness(b) < thickness(w) / 2);
    for (const a of tops)
      for (const b of bottoms) {
        const [from, to] = [Math.max(a.from, b.from), Math.min(a.to, b.to)];
        if (to - from < 0.05 * metre || [...walls, ...out].some((x) => overlap(x, { from, to }) > 0 && x.top < w.bottom && x.bottom > w.top)) continue;
        out.push({ from, to, top: w.top, bottom: w.bottom, style: 'hollow' });
      }
  }
  return out;
}

/** Pieces on one line, cut only by crossing walls or dirt, become one run. */
function intoRuns(pieces: Piece[], metre: number): Run[] {
  const lines: Piece[][] = [];
  for (const p of [...pieces].sort((a, b) => length(b) - length(a))) {
    const host = lines.find(([q]) => {
      const [t, u] = [thickness(p), thickness(q)];
      return Math.abs(middle(p) - middle(q)) <= Math.max(2, 0.22 * Math.min(t, u)) && Math.max(t, u) / Math.min(t, u) <= (length(p) < 0.4 * metre ? 1.6 : 1.35);
    });
    if (host) host.push(p);
    else if (length(p) > thickness(p) * 0.6) lines.push([p]);
  }
  return lines.flatMap((line) => {
    const out: Run[] = [];
    for (const p of line.sort((a, b) => a.from - b.from)) {
      const last = out.at(-1);
      if (!last || p.from - last.to > 0.42 * metre) {
        out.push({ ...p, openings: [], drawn: length(p) });
        continue;
      }
      const [a, b] = [last.drawn, length(p)];
      last.top = (last.top * a + p.top * b) / (a + b);
      last.bottom = (last.bottom * a + p.bottom * b) / (a + b);
      if (b > a) last.style = p.style;
      last.drawn += b;
      last.to = Math.max(last.to, p.to);
    }
    return out.filter((r) => length(r) > thickness(r) * 0.6);
  });
}

/** In a drawing with solid walls, a pair of lines from wall to wall is a glass front. */
function glassWalls(pairs: Piece[], along: Run[], across: Run[], metre: number): Run[] {
  return pairs
    .filter((p) => length(p) > 0.5 * metre && thickness(p) < 0.4 * metre)
    .filter((p) => !along.some((r) => overlap(r, p) > 0 && r.top < p.bottom && r.bottom > p.top))
    .filter((p) => ends(p).every((at) => across.some((r) => touches(r, at, middle(p), 0.06 * metre))))
    .filter((p) => !along.some((r) => Math.abs(middle(r) - middle(p)) < thickness(r) && Math.min(Math.abs(r.from - p.to), Math.abs(p.from - r.to)) < 0.4 * metre))
    .map((p) => ({ ...p, style: 'hollow', drawn: length(p), openings: [{ kind: 'window', from: p.from, to: p.to, confidence: 0.7 }] }));
}

const ends = (r: { from: number; to: number }) => [r.from, r.to];

/** Does the crossing run `r` stand at `at` along a wall whose middle is at `c`? */
function touches(r: Run, at: number, c: number, reach: number): boolean {
  return at > r.top - reach && at < r.bottom + reach && c > r.from - reach - thickness(r) && c < r.to + reach + thickness(r);
}

/** Doors, windows and passages between two pieces of the same wall. */
function bridgeGaps(side: Side, across: Run[], metre: number): Run[] {
  const runs = [...side.runs].sort((a, b) => a.from - b.from);
  const out: Run[] = [];
  for (const r of runs) {
    const before = out
      .filter((o) => o.to <= r.from + 1 && Math.max(thickness(o), thickness(r)) < 1.35 * Math.min(thickness(o), thickness(r)) + 1 && Math.abs(middle(o) - middle(r)) <= Math.max(2, 0.3 * Math.min(thickness(o), thickness(r))))
      .sort((a, b) => b.to - a.to)[0];
    const gap = before && { ...betweenWalls(before.to, r.from, middle(r), across, metre), top: Math.min(before.top, r.top), bottom: Math.max(before.bottom, r.bottom) };
    const crumbs = before && before.drawn + r.drawn < 0.5 * metre; // letters in a row
    const opening = gap && length(gap) < (crumbs ? 1.6 : 5) * metre && before.drawn + r.drawn > 0.12 * metre ? judgeGap(gap, side, metre, () => ends(gap).filter((at) => across.some((c) => touches(c, at, middle(gap), 0.05 * metre))).length) : null;
    if (!before || !opening || (crumbs && opening.kind !== 'door')) {
      out.push(r);
      continue;
    }
    const [a, b] = [before.drawn, r.drawn];
    before.top = (before.top * a + r.top * b) / (a + b);
    before.bottom = (before.bottom * a + r.bottom * b) / (a + b);
    if (b > a) before.style = r.style;
    before.drawn += b;
    before.to = r.to;
    before.openings.push(opening, ...r.openings);
  }
  return out;
}

/** A gap that starts at a crossing wall starts at its face. */
function betweenWalls(from: number, to: number, c: number, across: Run[], metre: number): { from: number; to: number } {
  for (const x of across) {
    if (c < x.from - thickness(x) || c > x.to + thickness(x)) continue;
    if (x.bottom > from && x.top < from + 0.2 * metre && x.bottom < to) from = x.bottom;
    if (x.top < to && x.bottom > to - 0.2 * metre && x.top > from) to = x.top;
  }
  return { from, to };
}

/** `walled`: how many ends of the gap lie at a crossing wall. Two means it may just be a room between two walls. */
function judgeGap(gap: Bar, side: Side, metre: number, walled: () => number): FoundOpening | null {
  const width = length(gap);
  const { from, to } = gap;
  if (width > 0.45 * metre && width < 2.6 * metre) {
    const tolerance = Math.max(1.5, 0.022 * metre);
    let swing = findSwing(side.ink, gap, tolerance);
    let door = gap;
    // a nib beside the door may have gone unnoticed
    for (let i = 1; !swing && i < 16 && walled() > 0; i++) {
      door = { ...gap, from: from + (i % 4) * 0.05 * metre, to: to - (i >> 2) * 0.05 * metre };
      if (length(door) > 0.55 * metre) swing = findSwing(side.ink, door, tolerance);
    }
    if (swing) return { kind: 'door', from: door.from, to: door.to, confidence: Math.min(0.97, swing.score), flipHinge: swing.hingeAtEnd ?? false, flipFacing: !swing.down };
  }
  const slack = Math.max(1, thickness(gap) * 0.12);
  const reach = 0.3 * metre; // a line that runs on is something else, such as a dimension line
  const covered = coverage(gap, side.bars.filter((l) => thickness(l) < 0.6 * thickness(gap) && middle(l) > gap.top - slack && middle(l) < gap.bottom + slack && l.from > from - reach && l.to < to + reach));
  if (width > 0.4 * metre && covered > 0.75) return { kind: 'window', from, to, confidence: 0.9 };
  if (walled() > 1 || width > 2.4 * metre) return null;
  return { kind: 'gap', from, to, confidence: width > 0.55 * metre && width < 1.5 * metre ? 0.65 : 0.5 };
}

function coverage(gap: { from: number; to: number }, lines: Bar[]): number {
  let at = gap.from;
  let sum = 0;
  for (const l of [...lines].sort((a, b) => a.from - b.from)) {
    const [f, t] = [Math.max(at, l.from), Math.min(gap.to, l.to)];
    if (t > f) [sum, at] = [sum + t - f, t];
  }
  return sum / length(gap);
}

/** A hollow wall runs on past its windows; extra lines between the faces show where they are. */
function windowsInHollowWall(r: Run, lines: Bar[], metre: number): void {
  const t = thickness(r);
  const inside = lines
    .filter((l) => l.top > r.top + t * 0.14 && l.bottom < r.bottom - t * 0.14 && l.from > r.from - 2 && l.to < r.to + 2 && length(l) > 0.42 * metre && length(l) < 4.5 * metre)
    .filter((l) => length(l) < length(r) * 0.92)
    .sort((a, b) => a.from - b.from);
  for (const l of inside) {
    const same = r.openings.find((o) => overlap(o, l) > -0.05 * metre);
    if (same?.kind === 'window') [same.from, same.to] = [Math.min(same.from, l.from), Math.max(same.to, l.to)];
    else if (!same) r.openings.push({ kind: 'window', from: l.from, to: l.to, confidence: 0.85 });
  }
}

/** A loose end facing a crossing wall: the door or window beside a corner. */
function reachAcross(r: Run, side: Side, across: Run[], metre: number): void {
  // furniture and lettering have loose ends all round
  const held = ends(r).some((at) => across.some((x) => touches(x, at, middle(r), 0.1 * metre)));
  if (!held && r.drawn < 0.4 * metre) return;
  const anchored = held && r.drawn > 0.5 * metre;
  for (const end of ['from', 'to'] as const) {
    const out = end === 'to' ? 1 : -1;
    const c = middle(r);
    if (across.some((x) => touches(x, r[end], c, 0.1 * metre))) continue;
    const face = (x: Run) => (out > 0 ? x.top : x.bottom);
    const next = across
      .filter((x) => (face(x) - r[end]) * out > 0 && c > x.from - thickness(r) && c < x.to + thickness(r))
      .sort((a, b) => (face(a) - face(b)) * out)[0];
    if (!next) continue;
    const gap = { from: Math.min(r[end], face(next)), to: Math.max(r[end], face(next)), top: r.top, bottom: r.bottom };
    if (length(gap) > 5 * metre || side.runs.some((o) => o !== r && overlap(o, gap) > 0 && o.top < r.bottom && o.bottom > r.top)) continue;
    const opening = judgeGap(gap, side, metre, () => 1);
    if (!opening || (opening.kind === 'gap' && (length(gap) > 1.35 * metre || !anchored))) continue;
    r.openings.push(opening);
    r[end] = face(next);
  }
}

/** Walls that carry on from one another in another thickness, a pixel out of line, get one middle line. */
function lineUp(runs: Run[], metre: number): void {
  const near = Math.max(2.5, 0.03 * metre);
  for (const r of [...runs].sort((a, b) => b.drawn - a.drawn))
    for (const o of runs) {
      const step = middle(r) - middle(o);
      if (o === r || o.drawn > r.drawn || !step || Math.abs(step) > near || overlap(o, r) < -0.6 * metre) continue;
      o.top += step;
      o.bottom += step;
    }
}

/** Ends go to the middle line of the wall they meet. */
function meetAtCorners(a: Run[], b: Run[], metre: number): void {
  const snap = (runs: Run[], across: Run[]) =>
    runs.map((r) => {
      const c = middle(r);
      const target = (at: number) => {
        const reach = (x: Run) => thickness(x) / 2 + 0.2 * metre;
        const near = across
          .filter((x) => Math.abs(at - middle(x)) <= reach(x) && c >= x.from - thickness(r) - 0.14 * metre && c <= x.to + thickness(r) + 0.14 * metre)
          .sort((x, y) => Math.abs(at - middle(x)) - Math.abs(at - middle(y)))[0];
        return near ? middle(near) : at;
      };
      return [target(r.from), target(r.to)];
    });
  const [forA, forB] = [snap(a, b), snap(b, a)];
  a.forEach((r, i) => ([r.from, r.to] = forA[i]));
  b.forEach((r, i) => ([r.from, r.to] = forB[i]));
}

/** Edge of a cupboard or a sofa that touches a wall, or stands free. */
function spur(r: Run, runs: Run[], across: Run[], metre: number): boolean {
  if (length(r) < 0.12 * metre) return true;
  if ((r.style === 'solid' && thickness(r) > 0.085 * metre) || length(r) > 2.5 * metre || r.openings.some((o) => o.kind === 'door')) return false;
  const meets = (x: Run, others: Run[]) => ends(x).filter((at) => others.some((o) => touches(o, at, middle(x), 0.1 * metre))).length;
  const met = meets(r, across);
  const bridged = r.openings.length > 0 && r.openings.every((o) => o.kind === 'gap'); // joined up only by a guess
  if (met === 2 && !bridged) return false;
  if (met !== 1 && !bridged) return true;
  if (met === 1 && r.openings.length) return true;
  const usual = [...runs, ...across].some((x) => x !== r && length(x) > 2.5 * metre && Math.abs(thickness(x) / thickness(r) - 1) < 0.15);
  return !usual;
}

/** Drops frames, title blocks, legends and stray marks: what is not joined to the building. */
function mainStructure(a: Run[], b: Run[], metre: number, page: Ink): Run[][] {
  const all = [...a.map((r) => ({ r, down: false })), ...b.map((r) => ({ r, down: true }))].filter(({ r }) => length(r) > 0.12 * metre);
  const box = ({ r, down }: (typeof all)[number]) => (down ? { x0: r.top, x1: r.bottom, y0: r.from, y1: r.to } : { x0: r.from, x1: r.to, y0: r.top, y1: r.bottom });
  const group = all.map((_, i) => i);
  const root = (i: number): number => (group[i] === i ? i : (group[i] = root(group[i])));
  const near = 0.03 * metre;
  const boxes = all.map(box);
  boxes.forEach((p, i) =>
    boxes.forEach((q, j) => {
      if (j > i && p.x0 < q.x1 + near && q.x0 < p.x1 + near && p.y0 < q.y1 + near && q.y0 < p.y1 + near) group[root(j)] = root(i);
    }),
  );
  const groups = [...new Set(group.map((_, i) => root(i)))].map((g) => {
    const of = all.filter((_, i) => root(i) === g);
    const bs = of.map(box);
    const size = { x0: Math.min(...bs.map((q) => q.x0)), x1: Math.max(...bs.map((q) => q.x1)), y0: Math.min(...bs.map((q) => q.y0)), y1: Math.max(...bs.map((q) => q.y1)) };
    return { of, size, total: of.reduce((s, x) => s + length(x.r), 0) };
  });
  const frame = (g: (typeof groups)[number]) =>
    g.of.length <= 6 &&
    !g.of.some((x) => x.r.openings.length) &&
    ((g.size.x1 - g.size.x0 > page.width * 0.85 && g.size.y1 - g.size.y0 > page.height * 0.85) ||
      groups.some((o) => o !== g && o.of.length >= 4 && o.size.x0 > g.size.x0 && o.size.x1 < g.size.x1 && o.size.y0 > g.size.y0 && o.size.y1 < g.size.y1));
  const real = groups.filter((g) => !frame(g));
  const most = Math.max(0, ...real.map((g) => g.total));
  const main = real.find((g) => g.total === most);
  const usual = main ? weightedMedian(main.of.map(({ r }) => ({ value: thickness(r), weight: length(r) }))) : 0;
  const kept = real.filter((g) => {
    if (g === main) return true;
    const inMain = main && g.size.x0 > main.size.x0 && g.size.x1 < main.size.x1 && g.size.y0 > main.size.y0 && g.size.y1 < main.size.y1;
    return inMain ? g.of.some((x) => x.r.drawn > 0.9 * metre && x.r.style === 'solid' && thickness(x.r) > usual * 0.5) : g.of.length >= 4 && g.total > most * 0.2;
  });
  const keep = new Set(kept.flatMap((g) => g.of.map((x) => x.r)));
  return [a.filter((r) => keep.has(r)), b.filter((r) => keep.has(r))];
}

function toWall(r: Run, down: boolean, metre: number, line: number): FoundWall {
  const pen = r.style === 'hollow' ? line : 0; // faces are the middles of their lines
  const c = middle(r);
  const point = (at: number) => (down ? { x: c, y: at } : { x: at, y: c });
  const openings = r.openings
    .map((o) => {
      const more = o.kind === 'window' ? -pen / 2 : pen / 2;
      return { ...o, from: Math.max(0, o.from - r.from - more), to: Math.min(length(r), o.to - r.from + more) };
    })
    .filter((o) => o.to - o.from > 0.3 * metre)
    .sort((p, q) => p.from - q.from)
    // the transposed picture swaps the sides of the wall
    .map((o) => (down && o.kind === 'door' ? { ...o, flipFacing: !o.flipFacing } : o));
  const confidence = r.style === 'solid' ? 0.95 : r.style === 'hollow' ? 0.85 : 0.5;
  return { start: point(r.from), end: point(r.to), thickness: thickness(r) - pen, style: r.style, openings, confidence };
}

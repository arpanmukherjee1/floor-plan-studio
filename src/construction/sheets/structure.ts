import { formatLength } from '../../geometry/units';
import { add, normalize, perp, scale, sub } from '../../geometry/vec';
import type { StructuralMember, Vec2 } from '../../types/model';
import type { View } from '../kit/paper';
import { GREY, INK, PALE } from '../kit/pen';
import { blockWalls, DIM_ROOM, dimensions, dimText, drawPlan, roomLabels, storeyBounds } from '../kit/plan';
import type { Sheet, SheetDef } from '../kit/sheet';
import type { DrawingModel } from '../model';
import type { SetOptions } from '../options';
import { loadBearing, memberLength, spansOf } from '../structure';
import { planSheets } from './planSheets';

const flat = (m: StructuralMember): [Vec2, Vec2] => [{ x: m.from.x, y: m.from.z }, { x: m.to.x, y: m.to.z }];

/** Outline of a horizontal member on the plan. */
function strip([a, b]: [Vec2, Vec2], w: number, longer = 0): Vec2[] {
  const d = normalize(sub(b, a));
  const n = scale(perp(d), w / 2);
  const [p, q] = [sub(a, scale(d, longer)), add(b, scale(d, longer))];
  return [add(p, n), add(q, n), sub(q, n), sub(p, n)];
}

/** Members of one kind and section share a mark: F1, C1, B1, L1. */
export function memberMarks(model: DrawingModel): Map<string, string> {
  const marks = new Map<string, string>();
  const known = new Map<string, string>();
  const count: Record<string, number> = {};
  for (const s of model.storeys)
    for (const m of model.structure.get(s.floor.id) ?? []) {
      const lintel = m.label?.toLowerCase().includes('lintel');
      const letter = lintel ? 'L' : { stripFooting: 'F', footing: 'P', column: 'C', beam: 'B', truss: 'T', purlin: 'PU', brace: 'BR', step: 'ST' }[m.kind];
      const key = `${letter}|${m.section.shape}|${m.section.w.toFixed(2)}|${m.section.d.toFixed(2)}|${lintel ? memberLength(m).toFixed(1) : ''}`;
      if (!known.has(key)) known.set(key, `${letter}${(count[letter] = (count[letter] ?? 0) + 1)}`);
      marks.set(m.id, known.get(key)!);
    }
  return marks;
}

const mm = (m: number) => Math.round(m * 1000);
export const sectionName = (m: StructuralMember): string =>
  m.section.shape === 'round' ? `Ø ${mm(m.section.w)}` : m.section.shape === 'I' ? `steel I-section, ${mm(m.section.d)} deep` : m.section.shape === 'truss' ? `truss, ${mm(m.section.d)} deep` : `${mm(m.section.w)} x ${mm(m.section.d)}`;

export function structureSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const marks = memberMarks(model);
  const { rules } = model;
  const ground = model.storeys.find((s) => s === model.house.ground);
  const out: SheetDef[] = [];
  if (ground) {
    const members = (model.structure.get(ground.floor.id) ?? []).filter((m) => m.kind === 'stripFooting' || m.kind === 'footing');
    out.push(...planSheets(options, { number: 'S-100', title: 'Foundation plan', box: storeyBounds(ground), room: DIM_ROOM }, (s, v) => {
      const { pen } = s;
      const fill = '#d5d8dc';
      const strips = members.filter((m) => m.kind === 'stripFooting');
      const edge = { width: 0.25, dash: [2, 1] };
      // edges first, then the fill over them, so crossing strips read as one
      for (const m of strips) pen.poly(strip(flat(m), m.section.w, m.section.w / 2).map(v.p), edge);
      for (const m of strips) pen.poly(strip(flat(m), m.section.w - 0.4 / v.k, m.section.w / 2 - 0.2 / v.k).map(v.p), null, fill);
      drawPlan(s, v, ground, { furniture: false, wall: '#8b9099', ink: PALE });
      blockWalls(s, v, ground);
      for (const m of members.filter((x) => x.kind === 'footing')) {
        const c = v.p(flat(m)[0]);
        pen.rect({ x: c.x - (m.section.w * v.k) / 2, y: c.y - (m.section.d * v.k) / 2, w: m.section.w * v.k, h: m.section.d * v.k }, { width: 0.25 }, fill);
        pen.rect({ x: c.x - 0.8, y: c.y - 0.8, w: 1.6, h: 1.6 }, null, INK);
        s.label(marks.get(m.id)!, c, { size: 2.3, bold: true, near: [{ x: 0, y: (m.section.d * v.k) / 2 + 2.2 }] });
      }
      dimensions(s, v, ground);
      for (const m of strips) {
        const [a, b] = flat(m);
        const c = v.p({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        const n = perp(normalize(sub(b, a)));
        const off = (m.section.w / 2) * v.k + 5;
        s.label(`${marks.get(m.id)}  ${mm(m.section.w)} x ${mm(m.section.d)}`, c, { size: 2.2, box: true, leader: true, near: [scale(n, off), scale(n, -off), add(scale(n, off), { x: 0, y: 6 })] });
      }
      const stacks = (model.services.get(ground.floor.id)?.points ?? []).filter((p) => p.kind === 'soilStack' || p.kind === 'waterEntry');
      for (const p of stacks) {
        const c = v.xy(p.position.x, p.position.z);
        pen.circle(c, 1.5, { width: 0.25, color: '#7a5230' }, '#ffffff');
        s.label(p.kind === 'soilStack' ? 'Sleeve 160 for soil pipe' : 'Sleeve 100 for water', c, { size: 2, color: '#7a5230', leader: true, near: [{ x: 0, y: 5 }, { x: 0, y: -5 }] });
      }
      s.use({ name: 'Strip or pad footing below ground', fill });
      s.use({ name: 'Wall above', fill: '#8b9099' });
      s.note(
        `Underside of footings ${rules.structure.stripDepth.toFixed(2)} m below the ground floor finish, on undisturbed ground. Confirm the depth with a site investigation: clay, trees and frost can ask for more.`,
        `Concrete ${rules.structure.concrete}. Widths assume firm ground with a safe bearing pressure of about 100 kN/m².`,
        'Slab on ground: 150 mm concrete with mesh on damp-proof membrane, insulation and 150 mm compacted hardcore.',
        'Set sleeves for drains and supplies before pouring.',
      );
    }));
  }
  model.storeys.forEach((st, i) => {
    out.push(...planSheets(options, { number: `S-2${i + 1}0`, title: `Structural plan - over ${st.floor.name}`, box: storeyBounds(st), room: DIM_ROOM }, (s, v) => {
      const carrying = loadBearing(st);
      const members = model.structure.get(st.floor.id) ?? [];
      drawPlan(s, v, st, { furniture: false, wallFill: (id) => (carrying.has(id) ? '#4a4d54' : '#d3d6db'), ink: GREY });
      blockWalls(s, v, st);
      dimensions(s, v, st);
      drawMembers(s, v, members, marks);
      for (const span of spansOf(st, rules)) spanArrow(s, v, span.room.centre, span.dir, span.length);
      roomLabels(s, v, st, { size: 2.2, color: GREY });
      schedule(s, members, marks);
      s.use({ name: 'Load-bearing wall', fill: '#4a4d54' });
      s.use({ name: 'Partition, carries nothing', fill: '#d3d6db' });
      s.use({ name: 'Joists or slab span this way', symbol: [{ d: 'M-4 0H4M-4 0L-3 -0.7M4 0L3 0.7' }] });
      const top = i === model.storeys.length - 1;
      s.note(
        top ? `Roof: ${model.roof.kind === 'pitched' ? 'trussed rafters at 400 to 600 mm centres' : 'timber joists at 400 mm centres or a 200 mm concrete slab'} spanning as shown, loads with snow to ${rules.structure.snow}.` : 'Floor above: 200 mm reinforced concrete slab, or timber joists at 400 mm centres, spanning as shown.',
        `Lintels bear at least ${mm(rules.structure.bearing)} mm on each side.`,
        'Beam sizes are first guesses from the span (span / 18). The engineer must calculate them.',
      );
      if (st.floor.structure?.some((m) => !m.auto)) s.note('Columns, beams and trusses are taken from the project.');
    }));
  });
  return out;
}

function drawMembers(s: Sheet, v: View, members: StructuralMember[], marks: Map<string, string>): void {
  const { pen } = s;
  const seen = new Map<string, number>();
  for (const m of members) {
    if (m.kind === 'stripFooting' || m.kind === 'footing' || m.kind === 'step') continue;
    const [a, b] = flat(m);
    const mark = marks.get(m.id)!;
    if (m.kind === 'column') {
      const c = v.p(a);
      const [w, d] = [Math.max(1.4, m.section.w * v.k), Math.max(1.4, m.section.d * v.k)];
      if (m.section.shape === 'round') pen.circle(c, w / 2, null, INK);
      else pen.rect({ x: c.x - w / 2, y: c.y - d / 2, w, h: d }, null, INK);
      s.labels.block({ x: c.x - w / 2, y: c.y - d / 2, w, h: d });
      s.label(mark, c, { size: 2, near: [{ x: 3, y: 3 }, { x: -3, y: 3 }] });
      s.use({ name: 'Column', fill: INK });
      continue;
    }
    const lintel = mark.startsWith('L');
    const style = lintel ? { width: 0.5, color: '#b45309' } : m.kind === 'purlin' || m.kind === 'brace' ? { width: 0.15, color: GREY } : { width: 0.5, color: '#1d4ed8', dash: m.kind === 'truss' ? [] : [4, 1, 1, 1] };
    pen.line(v.p(a), v.p(b), style);
    s.labels.blockLine(v.p(a), v.p(b));
    s.use({ name: lintel ? 'Lintel over an opening' : { beam: 'Beam above', truss: 'Roof truss', purlin: 'Purlin', brace: 'Bracing' }[m.kind as 'beam'] ?? m.kind, line: style });
    // many equal purlins: name a few
    const n = (seen.get(mark) ?? 0) + 1;
    seen.set(mark, n);
    if (n > (m.kind === 'purlin' || m.kind === 'brace' ? 2 : 14)) continue;
    const c = v.p({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const o = scale(perp(normalize(sub(b, a))), 4);
    s.label(mark, c, { size: 2.1, bold: true, color: style.color, near: [o, scale(o, -1), scale(o, 1.8), scale(o, -1.8)] });
  }
}

function spanArrow(s: Sheet, v: View, centre: Vec2, dir: Vec2, length: number): void {
  const l = Math.min(9, (length * v.k) / 3.2);
  const n0 = perp(dir);
  // beside the middle, off beams and lintels
  const spots = [5, -5, 9, -9, 14, -14].flatMap((k) => [0, l, -l, 1.7 * l, -1.7 * l].map((q) => add(add(v.p(centre), scale(n0, k)), scale(dir, q))));
  const c = spots.find((p) => s.labels.free({ x: p.x - Math.abs(dir.x) * l - 1, y: p.y - Math.abs(dir.y) * l - 1, w: 2 * Math.abs(dir.x) * l + 2, h: 2 * Math.abs(dir.y) * l + 2 })) ?? spots[0];
  const [a, b] = [add(c, scale(dir, -l)), add(c, scale(dir, l))];
  s.pen.line(a, b, { width: 0.25 });
  const n = perp(dir);
  // half arrowheads, the usual mark for a one-way span
  s.pen.line(a, add(a, add(scale(dir, 2), scale(n, 1.2))), { width: 0.25 });
  s.pen.line(b, add(b, add(scale(dir, -2), scale(n, -1.2))), { width: 0.25 });
  s.labels.block({ x: Math.min(a.x, b.x) - 1.4, y: Math.min(a.y, b.y) - 1.4, w: Math.abs(a.x - b.x) + 2.8, h: Math.abs(a.y - b.y) + 2.8 });
  s.label(formatLength(length, s.model.project.settings.units), c, { size: 2, color: GREY, near: [scale(n, 3), scale(n, -3), { x: 0, y: 4 }] });
}

/** Small table in the lower corner: mark, section, longest length, number. */
function schedule(s: Sheet, members: StructuralMember[], marks: Map<string, string>): void {
  const rows = new Map<string, { m: StructuralMember; n: number; l: number }>();
  for (const m of members) {
    if (m.kind === 'stripFooting' || m.kind === 'footing') continue;
    const k = marks.get(m.id)!;
    const r = rows.get(k) ?? { m, n: 0, l: 0 };
    rows.set(k, { m, n: r.n + 1, l: Math.max(r.l, memberLength(m)) });
  }
  const list = [...rows.entries()].slice(0, 12);
  if (!list.length) return;
  s.note(`Members: ${list.map(([k, r]) => `${k} = ${r.n} no. ${r.m.label?.toLowerCase() ?? r.m.kind} ${sectionName(r.m)}, up to ${dimText(r.l, s.model.project.settings.units)}`).join('; ')}.`);
}

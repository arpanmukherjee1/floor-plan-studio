import { add, dist, normalize, scale, sub } from '../../geometry/vec';
import { cableName, fallName, pipeName } from '../../services/codes';
import { planOf } from '../../services/generate/pointSet';
import { switchedRoom } from '../../services/generate/electric';
import { isLamp, roomOf } from '../../services/generate/circuits';
import { runLength } from '../../services/generate/runs';
import type { Storey } from '../../services/house';
import { kindOf, systemInfo } from '../../services/kinds';
import { circuitLines, demandOf, invertAt } from '../../services/report';
import { boundsOf } from '../../site/geometry/polygon';
import type { FloorServices, ServicePoint, ServiceRun, ServiceSystem, Vec2, Vec3 } from '../../types/model';
import { View } from '../kit/paper';
import { GREY, INK, PALE } from '../kit/pen';
import { blockWalls, drawPlan, roomLabels, storeyBounds } from '../kit/plan';
import type { Sheet, SheetDef } from '../kit/sheet';
import { table } from '../kit/table';
import type { DrawingModel } from '../model';
import type { SetOptions } from '../options';
import { planSheets } from './planSheets';

const servicesOf = (m: DrawingModel, st: Storey): FloorServices => m.services.get(st.floor.id)!;
const PLAN = { furniture: 'faint' as const, wall: '#b4b8bf', ink: '#8b9099' };

/** Numbers circuits through the whole building, as on the board. */
export function circuitNumbers(model: DrawingModel): Map<string, number> {
  const n = new Map<string, number>();
  for (const s of model.storeys) for (const c of servicesOf(model, s).circuits) n.set(c.id, n.size + 1);
  return n;
}

// ---------------------------------------------------------------------------
// Drawing points and runs
// ---------------------------------------------------------------------------

/** Symbols at true places; where several meet at one spot they line up along the wall with a thin line to the real point. */
function drawPoints(s: Sheet, v: View, points: ServicePoint[], o: { k?: number; tag?: (p: ServicePoint) => string | undefined } = {}): Map<string, Vec2> {
  const k = (o.k ?? 0.85) * (v.scale > 60 ? 0.85 : 1) * (v.scale > 150 ? 0.8 : 1);
  const placed: { at: Vec2; r: number }[] = [];
  const centres = new Map<string, Vec2>();
  for (const p of points) {
    const kind = kindOf(p.kind);
    const color = systemInfo(p.system)?.color ?? INK;
    const front = { x: -Math.sin(p.rotationY), y: Math.cos(p.rotationY) };
    const side = { x: front.y, y: -front.x };
    const at = v.p(planOf(p));
    const deep = kind.wall ? 1.4 * k : 0;
    const r = (kind.wall ? 1.7 : 1.6) * k;
    let shift = 0;
    const centre = (d: number) => add(add(at, scale(side, d)), scale(front, deep));
    const free = (d: number) => placed.every((q) => dist(q.at, centre(d)) > q.r + r);
    for (let d = 0; d < 14 && !free(shift); d += 0.8) shift = free(d) ? d : free(-d) ? -d : shift;
    const foot = add(at, scale(side, shift));
    if (Math.abs(shift) > 0.1) s.pen.line(at, foot, { width: 0.1, color });
    s.pen.marks(kind.symbol, foot, p.rotationY, k, { width: 0.22, color });
    const c = centre(shift);
    placed.push({ at: c, r });
    centres.set(p.id, c);
    s.labels.block({ x: c.x - r, y: c.y - r, w: 2 * r, h: 2 * r });
    s.use({ name: kind.name, symbol: kind.symbol, color });
  }
  points.forEach((p) => {
    const text = [o.tag?.(p), kindOf(p.kind).mark].filter(Boolean).join(' ');
    if (!text) return;
    const front = { x: -Math.sin(p.rotationY), y: Math.cos(p.rotationY) };
    const side = { x: front.y, y: -front.x };
    s.label(text, centres.get(p.id)!, { size: 1.8, color: systemInfo(p.system)?.color, reach: 9, near: [scale(front, 3.1), add(scale(front, 2.4), scale(side, 2.4)), add(scale(front, 2.4), scale(side, -2.4)), scale(side, 3.6), scale(side, -3.6)] });
  });
  return centres;
}

const flat = (r: Pick<ServiceRun, 'path'>): Vec2[] => r.path.map((p) => ({ x: p.x, y: p.z }));
const isLevel = (r: ServiceRun) => r.path.some((p, i) => i > 0 && Math.hypot(p.x - r.path[i - 1].x, p.z - r.path[i - 1].z) > 0.05);

function drawRuns(s: Sheet, v: View, runs: ServiceRun[], o: { width: (r: ServiceRun) => number; dash?: (r: ServiceRun) => number[]; color?: (r: ServiceRun) => string; block?: boolean }): void {
  for (const r of runs) if (isLevel(r)) {
    // hot and return pipes lie close to their partners: a little apart on paper
    const aside = r.system === 'hotWater' || r.label === 'Return' ? 0.8 : 0;
    const path = flat(r).map(v.p).map((p) => ({ x: p.x + aside, y: p.y + aside }));
    s.pen.path(path, { width: o.width(r), color: o.color?.(r) ?? systemInfo(r.system).color, dash: o.dash?.(r) });
    if (o.block !== false) path.slice(1).forEach((b, i) => s.labels.blockLine(path[i], b));
  }
}

/** Longest straight piece of a run: its middle, direction and length on paper. */
function longest(v: View, r: ServiceRun): { mid: Vec2; dir: Vec2; l: number } {
  const p = flat(r).map(v.p);
  let best = { mid: p[0], dir: { x: 1, y: 0 }, l: 0 };
  p.slice(1).forEach((b, i) => {
    const l = dist(p[i], b);
    if (l > best.l) best = { mid: scale(add(p[i], b), 0.5), dir: normalize(sub(b, p[i])), l };
  });
  return best;
}

function runLabel(s: Sheet, v: View, r: ServiceRun, text: string, min = 9): void {
  const { mid, dir, l } = longest(v, r);
  if (l < min) return;
  const n = { x: -dir.y, y: dir.x };
  s.label(text, mid, { size: 1.9, color: systemInfo(r.system).color, reach: 7, near: [scale(n, 2.2 + Math.abs(n.x) * s.pen.width(text, 1.9) * 0.5), scale(n, -2.2 - Math.abs(n.x) * s.pen.width(text, 1.9) * 0.5)] });
}

const inBox = (box: ReturnType<typeof boundsOf>, points: ServicePoint[]) => boundsOf([{ x: box.minX, y: box.minY }, { x: box.maxX, y: box.maxY }, ...points.map(planOf)]);
const each = (model: DrawingModel, fn: (st: Storey, i: number) => SheetDef[]) => model.storeys.flatMap(fn);

// ---------------------------------------------------------------------------
// Electrical
// ---------------------------------------------------------------------------

export function electricalSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { rules } = model;
  const numbers = circuitNumbers(model);
  const no = (p: ServicePoint) => (p.circuitId ? String(numbers.get(p.circuitId) ?? '') : undefined);
  const lighting = each(model, (st, i) => {
    const sv = servicesOf(model, st);
    const points = sv.points.filter((p) => p.system === 'lighting' || p.system === 'fire' || p.kind === 'ceilingFan' || p.kind === 'consumerUnit');
    if (points.length === 0) return [];
    return planSheets(options, { number: `E-1${i + 1}0`, title: `Lighting and ceiling plan - ${st.floor.name}`, box: inBox(storeyBounds(st), points.filter((p) => p.kind !== 'mastLight')), room: 12 }, (s, v) => {
      drawPlan(s, v, st, { ...PLAN, furniture: false });
      blockWalls(s, v, st);
      const centres = drawPoints(s, v, points, { tag: no });
      // from each switch to the lamps it works
      const lamps = points.filter((p) => isLamp(p) && !['outdoorLamp', 'emergencyLight', 'mastLight'].includes(p.kind));
      const wire = { width: 0.13, color: '#b58100', dash: [1.6, 0.8] };
      const drawn = new Set<string>();
      for (const sw of points.filter((p) => p.kind.startsWith('switch'))) {
        const room = switchedRoom(st, sw);
        const own = lamps.filter((p) => room && roomOf(st, p) === room);
        // in a hall the way to every lamp would only be a tangle
        const left = own.length > 12 ? [...own].sort((a, b) => dist(centres.get(a.id)!, centres.get(sw.id)!) - dist(centres.get(b.id)!, centres.get(sw.id)!)).slice(0, 1) : [...own];
        let at = centres.get(sw.id)!;
        // the switch reaches its nearest lamp, lamps link to each other once
        while (left.length) {
          left.sort((a, b) => dist(centres.get(a.id)!, at) - dist(centres.get(b.id)!, at));
          const next = left.shift()!;
          const to = centres.get(next.id)!;
          const key = [at, to].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).sort().join('|');
          if (!drawn.has(key)) bow(s, at, to, wire);
          drawn.add(key);
          at = to;
          if (drawn.has(room!.id)) break;
        }
        if (room) drawn.add(room.id);
      }
      s.use({ name: 'Switched together', line: wire });
      roomLabels(s, v, st, { size: 2.3, color: GREY });
      s.note(
        `Switches at ${mmText(rules.heights.switch)} above the floor${rules.switches.bathroom === 'outside' ? ', for rooms with a bath or shower outside the door' : ''}. Small numbers give the circuit.`,
        'Lights in rooms with a bath or shower: at least IP44 near the bath or shower.',
        'Smoke and heat alarms: mains-powered with battery backup, linked so that all sound together, at least 300 mm from walls and lamps.',
        'Lamps follow the plan; loads are typical LED values.',
      );
    });
  });
  const power = each(model, (st, i) => {
    const sv = servicesOf(model, st);
    const points = sv.points.filter((p) => (p.system === 'power' && p.kind !== 'ceilingFan') || p.system === 'data' || p.kind === 'heatSource');
    if (!points.length) return [];
    return planSheets(options, { number: `E-2${i + 1}0`, title: `Power and data plan - ${st.floor.name}`, box: inBox(storeyBounds(st), points.filter((p) => p.kind !== 'consumerUnit')), room: 12 }, (s, v) => {
      drawPlan(s, v, st, PLAN);
      blockWalls(s, v, st);
      const runs = sv.runs.filter((r) => (r.system === 'power' || r.system === 'data') && r.path.every((p) => p.y < 1.6));
      drawRuns(s, v, runs.filter((r) => r.label !== 'Supply cable'), { block: false, width: () => 0.12, color: (r) => (r.system === 'data' ? '#c4b5fd' : '#e8a98d'), dash: (r) => (r.system === 'data' ? [1.5, 0.8] : []) });
      drawPoints(s, v, points, { tag: no });
      roomLabels(s, v, st, { size: 2.3, color: GREY });
      s.use({ name: 'Cable route in the floor', line: { width: 0.2, color: '#e8a98d' } });
      s.use({ name: 'Data cable route', line: { width: 0.2, color: '#c4b5fd', dash: [1.5, 0.8] } });
      s.note(
        `Sockets at ${mmText(rules.heights.socket)}, over worktops at ${mmText(rules.heights.worktop)}, data at ${mmText(rules.heights.data)}, board at ${mmText(rules.heights.board)} above the floor. Small numbers give the circuit.`,
        `${rules.rcd}. Main protective bonding to water, gas and structural steel.`,
        'Routes are diagrams along the shortest way beside walls. In walls run cables only straight up, down or level from a fitting.',
        ...(rules.sockets.bathroom === 'none' ? ['No sockets in rooms with a bath or shower.'] : ['Sockets in wet areas and kitchens with 30 mA or GFCI protection.']),
      );
    });
  });
  return [...lighting, ...power, ...circuitSheets(model, options, numbers)];
}

const mmText = (m: number) => `${Math.round(m * 1000)} mm`;

/** A gentle arc, so that switch lines are not taken for walls. */
function bow(s: Sheet, a: Vec2, b: Vec2, style: { width: number; color: string; dash: number[] }): void {
  const l = dist(a, b);
  if (l < 3) return;
  const d = normalize(sub(b, a));
  const n = { x: -d.y, y: d.x };
  const [p, q] = [add(a, scale(d, 1.6)), sub(b, scale(d, 1.6))];
  const h = Math.min(6, l * 0.1);
  s.pen.path(Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return add(add(p, scale(sub(q, p), t)), scale(n, h * 4 * t * (1 - t)));
  }), style);
}

function circuitSheets(model: DrawingModel, options: SetOptions, numbers: Map<string, number>): SheetDef[] {
  const { rules } = model;
  const lines = circuitLines(model.project).sort((a, b) => numbers.get(a.circuit.id)! - numbers.get(b.circuit.id)!);
  if (!lines.length) return [];
  const demand = demandOf(lines, rules);
  const paper = options.paper;
  const rowsPer = paper === 'A4' ? 22 : 38;
  const pages = Math.ceil(lines.length / rowsPer);
  const schedule = Array.from({ length: pages }, (_, n): SheetDef => ({
    number: pages > 1 ? `E-300.${n + 1}` : 'E-300', title: `Circuit schedule${pages > 1 ? ` ${n + 1}/${pages}` : ''}`, paper,
    draw: (s) => {
      const { pen, area: a } = s;
      s.pen.text('Circuit schedule', { x: a.x, y: a.y + 6 }, { size: 4.5, bold: true });
      const y = table(s, a.x, a.y + 11, a.w - 4, [
        { head: 'No.', w: 0.6, align: 'right' }, { head: 'Circuit', w: 3.4 }, { head: 'Storey', w: 1.8 }, { head: 'Points', w: 0.9, align: 'right' }, { head: 'Load W', w: 1, align: 'right' },
        { head: 'Design A', w: 1, align: 'right' }, { head: 'Breaker', w: 1.2, align: 'right' }, { head: 'Cable', w: 1.6 }, { head: 'Layout', w: 1 }, { head: 'RCD 30 mA', w: 1.1 }, { head: 'Length m', w: 1.1, align: 'right' },
      ], lines.slice(n * rowsPer, (n + 1) * rowsPer).map((l) => [
        String(numbers.get(l.circuit.id)), l.circuit.name, model.storeys.find((st) => st.floor.id === l.floorId)?.floor.name ?? '', String(l.points.length), String(Math.round(l.watts)),
        l.amps.toFixed(1), `${l.circuit.breaker} A`, cableName(rules, l.circuit.cable), l.ring ? 'Ring' : 'Radial', l.circuit.rcd ? 'Yes' : 'No', String(Math.ceil(l.cableLength)),
      ]));
      if (n === pages - 1) {
        const text = [`Connected load ${(demand.connected / 1000).toFixed(1)} kW`, `Maximum demand after diversity ${(demand.maximum / 1000).toFixed(1)} kW`, `Supply ${demand.phases === 3 ? 'three-phase' : 'single-phase'}, about ${demand.amps} A per phase; main switch ${demand.phases === 3 ? Math.max(63, Math.ceil(demand.amps / 10) * 10) : rules.mainSwitch} A`];
        text.forEach((t, i) => pen.text(t, { x: a.x, y: y + 7 + i * 5 }, { size: 3, bold: i === 1 }));
      }
      s.note('Design current of socket circuits: the largest appliance in full and a fifth of the others.', 'Cable sizes are for short indoor routes. Correct them for grouping, insulation and temperature, and check the voltage drop.', `Protection: ${rules.rcd}.`);
    },
  }));
  return [...schedule, {
    number: 'E-310', title: 'Distribution diagram', paper,
    draw: (s) => {
      const { pen, area: a } = s;
      const perRow = Math.max(6, Math.floor((a.w - 12) / 14.5));
      const rows = Math.ceil(lines.length / perRow);
      const color = systemInfo('power').color;
      const wire = { width: 0.35 };
      const top = a.y + 16;
      pen.text('Distribution diagram', { x: a.x, y: a.y + 6 }, { size: 4.5, bold: true });
      const box = (x: number, y: number, w: number, h: number, t: string[]) => {
        pen.rect({ x, y, w, h }, { width: 0.25 }, '#ffffff');
        t.forEach((l, i) => pen.text(l, { x: x + w / 2, y: y + h / 2 + (i - (t.length - 1) / 2) * 3.2 }, { size: 2.3, align: 'center', valign: 'middle', bold: !i }));
      };
      const y = top + 6;
      pen.line({ x: a.x + 6, y }, { x: a.x + 150, y }, wire);
      box(a.x + 2, y - 6, 30, 12, ['Utility supply', `${rules.volts}${demand.phases === 3 ? '/400' : ''} V`]);
      box(a.x + 42, y - 6, 24, 12, ['Meter', 'kWh']);
      box(a.x + 76, y - 6, 32, 12, ['Main switch', `${demand.phases === 3 ? Math.max(63, Math.ceil(demand.amps / 10) * 10) : rules.mainSwitch} A`]);
      box(a.x + 118, y - 6, 32, 12, ['Surge protection', 'type 2']);
      // protective earth
      pen.line({ x: a.x + 54, y: y + 6 }, { x: a.x + 54, y: y + 12 }, wire);
      [4, 2.6, 1.2].forEach((w, i) => pen.line({ x: a.x + 54 - w / 2, y: y + 12 + i * 0.9 }, { x: a.x + 54 + w / 2, y: y + 12 + i * 0.9 }, wire));
      pen.text(rules.earthRod ? 'Earth electrode' : 'Main earthing terminal', { x: a.x + 58, y: y + 13.5 }, { size: 2.1, color: GREY });
      const step = Math.min(78, (a.h - 40) / rows);
      const feed = a.x + 92;
      let last = y + 6;
      for (let r = 0; r < rows; r++) {
        const by = y + 20 + r * step;
        pen.line({ x: feed, y: last }, { x: feed, y: by }, { width: 0.5 });
        last = by;
        const list = lines.slice(r * perRow, (r + 1) * perRow);
        pen.line({ x: a.x + 4, y: by }, { x: Math.max(feed, a.x + 6 + list.length * 14.5), y: by }, { width: 0.9 });
        list.forEach((l, i) => {
          const x = a.x + 11 + i * 14.5;
          pen.line({ x, y: by }, { x, y: by + 5 }, wire);
          // breaker: open contact with a cross
          pen.line({ x, y: by + 10 }, { x: x - 2, y: by + 5.5 }, wire);
          pen.line({ x: x - 0.8, y: by + 4.2 }, { x: x + 0.8, y: by + 5.8 }, { width: 0.25 });
          pen.line({ x: x + 0.8, y: by + 4.2 }, { x: x - 0.8, y: by + 5.8 }, { width: 0.25 });
          if (l.circuit.rcd) {
            const p = { x, y: by + 13 };
            pen.marks([{ d: 'M-2 0a2 1 0 1 0 4 0a2 1 0 1 0 -4 0z' }], p, 0, 1, { width: 0.2 });
          }
          pen.line({ x, y: by + 10 }, { x, y: by + 25 }, wire);
          pen.arrow({ x, y: by + 25 }, { x, y: by + 28 }, wire, 1.6);
          pen.text(`${l.circuit.breaker} A`, { x: x + 1.2, y: by + 8 }, { size: 2.1, bold: true });
          pen.text(cableName(rules, l.circuit.cable), { x: x + 3.1, y: by + 24.5 }, { size: 2, angle: 90 });
          pen.circle({ x, y: by + 31 }, 2.4, { width: 0.2, color }, '#ffffff');
          pen.text(String(numbers.get(l.circuit.id)), { x, y: by + 31 }, { size: 2.3, bold: true, align: 'center', valign: 'middle', color });
          pen.wrap(l.circuit.name, 30, 2.2).slice(0, 2).forEach((t, k) => pen.text(t, { x: x + 0.2 + (k ? 3 : 0), y: by + 35 + pen.width(t, 2.2) }, { size: 2.2, angle: 90 }));
        });
      }
      s.use({ name: 'Circuit breaker', symbol: [{ d: 'M0 -2.6V-1M0 2.6L-1.4 -0.4M-0.6 -1.6L0.6 -0.4M0.6 -1.6L-0.6 -0.4' }] });
      s.use({ name: 'Residual-current device, 30 mA', symbol: [{ d: 'M-2 0a2 1 0 1 0 4 0a2 1 0 1 0 -4 0zM0 -2V2' }] });
      s.note('Circuit numbers match the plans and the schedule.', 'The earthing system (TN-S, TN-C-S or TT) has to be confirmed by the network operator.');
    },
  }];
}

// ---------------------------------------------------------------------------
// Water and drainage
// ---------------------------------------------------------------------------

export function waterSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { rules } = model;
  const supply = each(model, (st, i) => {
    const sv = servicesOf(model, st);
    const points = sv.points.filter((p) => ['coldWater', 'hotWater', 'gas'].includes(p.system));
    if (!points.length) return [];
    return planSheets(options, { number: `P-1${i + 1}0`, title: `Water supply - ${st.floor.name}`, box: inBox(storeyBounds(st), points), room: 14 }, (s, v) => {
      drawPlan(s, v, st, PLAN);
      blockWalls(s, v, st);
      const runs = sv.runs.filter((r) => ['coldWater', 'hotWater', 'gas'].includes(r.system));
      s.pen.clipRect(s.area, () => drawRuns(s, v, runs, { width: (r) => (r.size >= rules.water.main ? 0.5 : 0.3), dash: (r) => (r.system === 'hotWater' ? [3, 1] : r.system === 'gas' ? [5, 1, 1, 1] : []) }));
      drawPoints(s, v, points, { k: 0.8, tag: (p) => (['waterEntry', 'waterHeater', 'waterTank'].includes(p.kind) ? p.label : undefined) });
      const done = new Set<string>();
      for (const r of [...runs].filter(isLevel).sort((a, b) => runLength(b) - runLength(a))) {
        const key = `${r.system}${r.size}${Math.round(longest(v, r).mid.x / 40)}${Math.round(longest(v, r).mid.y / 40)}`;
        if (done.has(key)) continue;
        done.add(key);
        runLabel(s, v, r, pipeName(rules, r.size));
      }
      roomLabels(s, v, st, { size: 2.3, color: GREY });
      s.use({ name: 'Cold water pipe', line: { width: 0.5, color: systemInfo('coldWater').color } });
      if (runs.some((r) => r.system === 'hotWater')) s.use({ name: 'Hot water pipe, insulated', line: { width: 0.5, color: systemInfo('hotWater').color, dash: [3, 1] } });
      if (runs.some((r) => r.system === 'gas')) s.use({ name: 'Gas pipe', line: { width: 0.5, color: systemInfo('gas').color, dash: [3, 1, 1, 1] } });
      s.note(
        `Pipes in ${rules.water.pipe}, sizes are nominal diameters. Service pipe ${pipeName(rules, rules.water.service)} at least ${mmText(rules.water.cover)} deep.`,
        'Pipes run in the floor beside the walls and rise behind the fittings. Keep cold pipes away from hot ones and insulate both.',
        'Store hot water at 60 °C or more and limit it at baths, showers and basins with mixing valves.',
        'Fit a stop valve at the entry and an isolating valve at every fitting; backflow protection at garden taps.',
        ...(rules.water.roofTank ? ['Supply from an overhead tank; size it for one day of use.'] : []),
      );
    });
  });
  const drains = each(model, (st, i) => {
    const sv = servicesOf(model, st);
    const points = sv.points.filter((p) => p.system === 'drainage' || p.system === 'rainwater');
    if (!points.length) return [];
    return planSheets(options, { number: `P-2${i + 1}0`, title: `Drainage - ${st.floor.name}`, box: inBox(storeyBounds(st), points), room: 14, coarsest: 200 }, (s, v) => {
      drawPlan(s, v, st, PLAN);
      blockWalls(s, v, st);
      const runs = sv.runs.filter((r) => (r.system === 'drainage' || r.system === 'rainwater') && isLevel(r));
      drawRuns(s, v, runs, { width: (r) => (r.size >= 100 ? 0.6 : 0.35), dash: (r) => (r.system === 'rainwater' ? [4, 1.2] : []) });
      for (const r of runs.filter((x) => x.slope && dist(flat(x)[0], flat(x).at(-1)!) * v.k > 14)) {
        const { mid, dir } = longest(v, r);
        s.pen.arrow(sub(mid, scale(dir, 1)), add(mid, scale(dir, 1.4)), { width: 0.1, color: systemInfo(r.system).color }, 2.2);
      }
      drawPoints(s, v, points, { k: v.scale > 60 ? 1 : 0.9 });
      for (const p of points.filter((x) => ['manhole', 'rainChamber', 'sewer', 'soakaway', 'soilStack', 'gully'].includes(x.kind))) {
        const inv = invertAt(sv, p.id);
        const name = p.kind === 'sewer' ? (p.label ?? 'Public sewer') : p.kind === 'gully' ? 'Gully' : (p.label ?? kindOf(p.kind).name);
        const level = inv !== undefined && ['manhole', 'rainChamber', 'sewer', 'soakaway'].includes(p.kind) ? `\nIL ${(inv + st.floor.elevation).toFixed(2)}` : '';
        s.label(name + level, v.p(planOf(p)), { size: 2, box: true, leader: true, color: systemInfo(p.system).color, near: [{ x: 9, y: -5 }, { x: -9, y: -5 }, { x: 9, y: 5 }, { x: -9, y: 5 }] });
      }
      const done = new Set<string>();
      for (const r of runs.sort((a, b) => longest(v, b).l - longest(v, a).l)) {
        const m = longest(v, r);
        const key = `${r.system}${r.size}${Math.round(m.mid.x / 30)}${Math.round(m.mid.y / 30)}`;
        if (done.has(key)) continue;
        done.add(key);
        runLabel(s, v, r, `${pipeName(rules, r.size)}${r.slope ? ` ${fallName(r.slope)}` : ''}`, 11);
      }
      roomLabels(s, v, st, { size: 2.3, color: GREY });
      if (runs.some((r) => r.system === 'drainage')) s.use({ name: 'Foul drain', line: { width: 0.6, color: systemInfo('drainage').color } });
      if (runs.some((r) => r.system === 'rainwater')) s.use({ name: 'Rainwater drain', line: { width: 0.6, color: systemInfo('rainwater').color, dash: [3, 1] } });
      s.note(
        `Falls: branches ${fallName(rules.waste.branchFall)}, buried drains ${fallName(rules.waste.drainFall)}. IL = invert level in metres above the ground floor finish.`,
        `Stacks ${pipeName(rules, rules.waste.stack)}, vented at least 900 mm above any window within 3 m. Every fitting has its own trap.`,
        'Foul and rainwater drains stay separate. Bed and surround buried pipes with granular material; use flexible joints where they pass walls.',
        'Position and level of the public sewer are assumed. Where foul and rainwater drains cross, set their levels at least 100 mm apart.',
        ...(points.some((p) => p.kind === 'soakaway') ? [`Soakaway at least ${rules.rain.soakawayDistance} m from buildings; prove the ground with a percolation test.`] : []),
      );
    });
  });
  return [...supply, ...drains, ...riserSheet(model, options)];
}

/** All water and waste pipes in one oblique picture, with the levels of the storeys. */
function riserSheet(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { rules } = model;
  const systems: ServiceSystem[] = ['coldWater', 'hotWater', 'drainage'];
  const all = model.storeys.flatMap((st) => servicesOf(model, st).runs.filter((r) => systems.includes(r.system)).map((r) => ({ r, st })));
  if (all.length < 3) return [];
  const [c, n] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  const iso = (p: Vec3, e: number): Vec2 => ({ x: (p.x - p.z) * c, y: (p.x + p.z) * n - (p.y + e) * 1 });
  return [{
    number: 'P-300', title: 'Water and drainage, isometric riser diagram', paper: options.paper,
    draw: (s) => {
      const near = (r: ServiceRun) => r.path.every((p) => model.storeys.some((st) => st.outlines.some((o) => {
        const b = boundsOf(o);
        return p.x > b.minX - 1.6 && p.x < b.maxX + 1.6 && p.z > b.minY - 1.6 && p.z < b.maxY + 1.6;
      })));
      const list = all.filter(({ r }) => near(r));
      const box = boundsOf([...list.flatMap(({ r, st }) => r.path.map((p) => iso(p, st.floor.elevation))), ...model.storeys.flatMap((st) => st.outlines.flat().map((p) => iso({ x: p.x, y: 0, z: p.y }, st.floor.elevation)))]);
      const k = Math.min((s.area.w - 40) / (box.maxX - box.minX), (s.area.h - 30) / (box.maxY - box.minY));
      const v = new View(1000 / k, s.area.x + s.area.w / 2 - ((box.minX + box.maxX) / 2) * k, s.area.y + s.area.h / 2 - ((box.minY + box.maxY) / 2) * k);
      for (const st of model.storeys)
        for (const o of st.outlines) {
          s.pen.poly(o.map((p) => v.p(iso({ x: p.x, y: 0, z: p.y }, st.floor.elevation))), { width: 0.15, color: PALE, dash: [2, 1.2] }, st.level ? undefined : '#fafafa');
          const left = o.reduce((a, b) => (iso({ x: a.x, y: 0, z: a.y }, 0).x < iso({ x: b.x, y: 0, z: b.y }, 0).x ? a : b));
          const p = v.p(iso({ x: left.x, y: 0, z: left.y }, st.floor.elevation));
          s.label(`${st.floor.name} ${st.floor.elevation >= 0 ? '+' : ''}${st.floor.elevation.toFixed(2)}`, p, { size: 2.3, color: GREY, near: [{ x: -4, y: -5 }] });
        }
      for (const { r, st } of list) {
        const pts = r.path.map((p) => v.p(iso(p, st.floor.elevation)));
        s.pen.path(pts, { width: r.system === 'drainage' ? (r.size > 90 ? 0.8 : 0.5) : 0.35, color: systemInfo(r.system).color, dash: r.system === 'hotWater' ? [2.4, 0.9] : [] });
        pts.slice(1).forEach((b, i) => s.labels.blockLine(pts[i], b));
      }
      const named = new Set<string>();
      for (const st of model.storeys)
        for (const p of servicesOf(model, st).points) {
          if (!['waste', 'wcPan', 'waterEntry', 'waterHeater', 'soilStack', 'gully', 'waterTank', 'floorDrain', 'outsideTap'].includes(p.kind)) continue;
          const at = v.p(iso(p.position, st.floor.elevation));
          s.pen.circle(at, 0.7, null, systemInfo(p.system).color);
          const text = p.kind === 'soilStack' ? (p.label ?? 'Soil stack') : p.kind === 'gully' ? 'Gully' : p.kind === 'wcPan' ? 'WC' : (p.label ?? kindOf(p.kind).name);
          if (p.kind === 'soilStack' && named.has(text)) continue;
          named.add(text);
          s.label(text, at, { size: 2.2, box: true, leader: true, reach: 30, near: [{ x: 0, y: -8 }, { x: 10, y: -6 }, { x: -10, y: -6 }] });
        }
      const sized = new Set<string>();
      for (const { r, st } of [...list].sort((a, b) => runLength(b.r) - runLength(a.r))) {
        const key = `${r.system}${r.size}`;
        if (sized.has(key) || runLength(r) < 0.8) continue;
        sized.add(key);
        const i = r.path.length > 2 ? 1 : 0;
        const [a, b] = [v.p(iso(r.path[i], st.floor.elevation)), v.p(iso(r.path[i + 1], st.floor.elevation))];
        s.label(`${pipeName(rules, r.size)}${r.slope ? ` ${fallName(r.slope)}` : ''}`, scale(add(a, b), 0.5), { size: 2, color: systemInfo(r.system).color, leader: true, near: [{ x: 5, y: -3 }, { x: -5, y: -3 }] });
      }
      s.use({ name: 'Cold water', line: { width: 0.5, color: systemInfo('coldWater').color } });
      s.use({ name: 'Hot water', line: { width: 0.5, color: systemInfo('hotWater').color, dash: [2.4, 0.9] } });
      s.use({ name: 'Waste, soil and vent', line: { width: 0.8, color: systemInfo('drainage').color } });
      s.note('Diagram, not to scale. One size of each kind is marked; sizes of all pipes are on the plans.', 'Dashed outlines show the floors.');
    },
  }];
}

// ---------------------------------------------------------------------------
// Air and heat
// ---------------------------------------------------------------------------

export function airSheets(model: DrawingModel, options: SetOptions): SheetDef[] {
  const { rules } = model;
  return each(model, (st, i) => {
    const sv = servicesOf(model, st);
    const points = sv.points.filter((p) => p.system === 'ventilation' || p.system === 'heating' || p.kind === 'acOutlet' || p.kind === 'ceilingFan');
    if (!points.length) return [];
    return planSheets(options, { number: `M-1${i + 1}0`, title: `Ventilation and heating - ${st.floor.name}`, box: inBox(storeyBounds(st), points), room: 14 }, (s, v) => {
      drawPlan(s, v, st, PLAN);
      blockWalls(s, v, st);
      const ducts = sv.runs.filter((r) => r.system === 'ventilation' && isLevel(r));
      const pipes = sv.runs.filter((r) => r.system === 'heating' && isLevel(r));
      for (const d of ducts) s.pen.path(flat(d).map(v.p), { width: Math.max(0.6, (d.size / 1000) * v.k), color: '#cfe8d6' });
      drawRuns(s, v, pipes, { width: () => 0.3, color: (r) => (r.label === 'Return' ? '#6b7fd7' : '#c2413b'), dash: (r) => (r.label === 'Return' ? [2.4, 1] : []) });
      drawPoints(s, v, points, {
        k: 0.9,
        tag: (p) => (p.kind === 'heatSource' ? p.label : ['radiator', 'towelRadiator', 'unitHeater'].includes(p.kind) ? `${p.load} W` : ['extractFan', 'cookerHood', 'roofFan'].includes(p.kind) ? `${p.load} l/s` : p.kind === 'airInlet' ? p.label : undefined),
      });
      for (const d of ducts) runLabel(s, v, d, `duct ${pipeName(rules, d.size)}`, 6);
      const done = new Set<string>();
      for (const r of pipes.filter((x) => x.label !== 'Return').sort((a, b) => runLength(b) - runLength(a))) {
        if (done.has(String(r.size))) continue;
        done.add(String(r.size));
        runLabel(s, v, r, pipeName(rules, r.size));
      }
      roomLabels(s, v, st, { size: 2.3, color: GREY });
      if (ducts.length) s.use({ name: 'Extract duct', fill: '#cfe8d6' });
      if (pipes.length) {
        s.use({ name: 'Heating flow', line: { width: 0.4, color: '#c2413b' } });
        s.use({ name: 'Heating return', line: { width: 0.4, color: '#6b7fd7', dash: [2.4, 1] } });
      }
      s.note(
        `Extract rates: kitchen ${rules.air.kitchen} l/s at the hood, bathroom ${rules.air.bathroom} l/s, WC ${rules.air.wc} l/s. Fresh air for the home at least ${rules.air.freshPerM2} l/s per m² of floor.`,
        'Leave a 10 mm gap under inner doors so air can pass.',
        'Ducts to the outside with a fall outwards, insulated in cold spaces.',
        ...(rules.heat.wattsPerM2 && points.some((p) => p.system === 'heating') ? [`Heat outputs from ${rules.heat.wattsPerM2} W/m². Work out the real heat loss before ordering.`] : []),
        ...(points.some((p) => p.kind === 'heatSource') ? ['Keep heating pipes 15 mm clear of the floor and insulate them outside heated rooms.'] : []),
      );
    });
  });
}

import { add, dot, normalize, perp, scale, sub } from '../../geometry/vec';
import { doorStyle } from '../../geometry/openings';
import { wallLength } from '../../geometry/walls';
import { facadeOpenings } from '../../site/geometry/facadeOpenings';
import { boundsOf, type Bounds } from '../../site/geometry/polygon';
import { GROUND_Y } from '../../site/constants';
import type { StructuralMember, Vec2, Vec3 } from '../../types/model';
import { PARAPET, ROOF_DEPTH, roofHeightAt, SLAB, type DrawingModel } from '../model';
import type { View } from './paper';
import { GREY, INK, PALE } from './pen';
import type { Sheet } from './sheet';
import { dimText } from './plan';

/** Elevations and sections. Coordinates in a view are (across, -height), so that paper runs downwards. */

export type Facing = 'north' | 'south' | 'east' | 'west';

/** Looking at the side of the building that faces this way on the plan; `u` runs to the viewer's right. */
export const LOOK: Record<Facing, { out: Vec2; u: Vec2 }> = {
  north: { out: { x: 0, y: -1 }, u: { x: -1, y: 0 } },
  south: { out: { x: 0, y: 1 }, u: { x: 1, y: 0 } },
  east: { out: { x: 1, y: 0 }, u: { x: 0, y: -1 } },
  west: { out: { x: -1, y: 0 }, u: { x: 0, y: 1 } },
};

/** The side's true compass name, given how the plan is turned. */
export function compass(f: Facing, northDeg: number): string {
  const base = { north: 0, east: 90, south: 180, west: 270 }[f];
  const names = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
  return names[(((Math.round((base - northDeg) / 45) % 8) + 8) % 8)];
}

interface Surface {
  pts: Vec2[]; // (across, height)
  depth: number; // towards the viewer
  fill: string;
  line?: { width: number; color: string };
  detail?: (v: View, s: Sheet) => void;
}

export function elevationBounds(model: DrawingModel, f: Facing): Bounds {
  const { u } = LOOK[f];
  const xs = [...model.storeys.flatMap((s) => s.outlines.flat()), ...model.roof.pitched.flatMap((r) => r.slopes.flatMap((x) => x.points.map((p) => ({ x: p.x, y: p.z }))))].map((p) => dot(p, u));
  const all = xs.length ? xs : [0, 1];
  return { minX: Math.min(...all), maxX: Math.max(...all), minY: -Math.max(model.roof.top, 2), maxY: 0.4 };
}

export function drawElevation(s: Sheet, v: View, f: Facing): void {
  const { model } = s;
  const { out, u } = LOOK[f];
  const surfaces: Surface[] = [];
  const at = (p: Vec2, h: number): Vec2 => ({ x: dot(p, u), y: h });
  for (const { floor, outlines } of model.storeys) {
    const y0 = floor.elevation;
    const last = floor === model.storeys.at(-1)!.floor;
    for (const outline of outlines) {
      outline.forEach((a, i) => {
        const b = outline[(i + 1) % outline.length];
        const d = normalize(sub(b, a));
        const n = { x: d.y, y: -d.x };
        if (dot(n, out) < 0.05) return;
        const wall = floor.walls.reduce((m, w) => Math.max(m, w.height), 0);
        const h = last ? y0 + wall : y0 + wall + SLAB;
        const top = last && model.roof.kind === 'flat' ? h + (model.roof.assumed ? ROOF_DEPTH : PARAPET) : h;
        const bottom = y0 > 0.5 ? y0 : GROUND_Y;
        surfaces.push({ pts: [at(a, bottom), at(b, bottom), at(b, top), at(a, top)], depth: (dot(a, out) + dot(b, out)) / 2, fill: '#ffffff' });
      });
    }
    for (const o of facadeOpenings(floor, outlines)) {
      const k = dot(o.out, out);
      if (k < 0.3) continue;
      const c = dot(o.at, u);
      const w = (o.width / 2) * k;
      const box = (g: number): Vec2[] => [{ x: c - w + g, y: y0 + o.y0 + g }, { x: c + w - g, y: y0 + o.y0 + g }, { x: c + w - g, y: y0 + o.y1 - g }, { x: c - w + g, y: y0 + o.y1 - g }];
      surfaces.push({
        pts: box(0), depth: dot(o.at, out) + 0.02, fill: o.opening.kind === 'window' || (o.opening.kind === 'door' && ['sliding', 'glazed'].includes(doorStyle(o.opening))) ? '#e6eef4' : o.opening.kind === 'door' ? '#efece6' : '#d9dbdf',
        detail: (vw, sh) => {
          const p = (q: Vec2) => vw.xy(q.x, -q.y);
          const thin = { width: 0.13, color: '#40434a' };
          if (o.opening.kind !== 'opening') sh.pen.poly(box(0.06).map(p), thin);
          const panes = o.opening.kind === 'window' ? Math.max(1, Math.round(o.width / 0.8)) : o.width >= 1.6 ? 2 : 1;
          for (let i = 1; i < panes; i++) sh.pen.line(p({ x: c - w + (2 * w * i) / panes, y: y0 + o.y0 + 0.06 }), p({ x: c - w + (2 * w * i) / panes, y: y0 + o.y1 - 0.06 }), thin);
          const tag = sh.model.tags.get(o.opening.id);
          if (tag) {
            const m = p({ x: c, y: y0 + (o.y0 + o.y1) / 2 });
            sh.pen.rect({ x: m.x - 2.2, y: m.y - 1.4, w: 4.4, h: 2.8 }, null, '#ffffff');
            sh.pen.text(tag, m, { size: 2, align: 'center', valign: 'middle', color: GREY });
          }
        },
      });
    }
  }
  for (const r of model.roof.pitched) {
    for (const g of r.gables) surfaces.push(flatten(g, u, out, '#ffffff'));
    for (const slope of r.slopes) {
      const surface = flatten(slope.points, u, out, '#e4e4e2');
      const d = normalize(sub(slope.eave[1], slope.eave[0]));
      const n = { x: d.y, y: -d.x };
      if (dot(n, out) > -0.2) surfaces.push({ ...surface, depth: surface.depth + 0.3 });
    }
  }
  // far things first; what is nearer covers them
  surfaces.sort((a, b) => a.depth - b.depth);
  for (const q of surfaces) {
    s.pen.poly(q.pts.map((p) => v.xy(p.x, -p.y)), q.line ?? { width: 0.25, color: INK }, q.fill);
    q.detail?.(v, s);
  }
  const box = elevationBounds(model, f);
  const g = v.xy(0, -GROUND_Y).y;
  s.pen.line({ x: v.xy(box.minX - 0.9, 0).x, y: g }, { x: v.xy(box.maxX, 0).x + 2, y: g }, { width: 0.6 });
  levels(s, v, box, levelList(model));
}

function flatten(points: Vec3[], u: Vec2, out: Vec2, fill: string): Surface {
  return {
    pts: points.map((p) => ({ x: dot({ x: p.x, y: p.z }, u), y: p.y })),
    depth: points.reduce((s, p) => s + dot({ x: p.x, y: p.z }, out), 0) / points.length, fill,
  };
}

function levelList(model: DrawingModel): [string, number][] {
  const list: [string, number][] = [['Ground', GROUND_Y], ...model.storeys.map((s): [string, number] => [s.floor.name, s.floor.elevation])];
  list.push([model.roof.kind === 'pitched' ? 'Eaves' : 'Ceiling', model.roof.base], [model.roof.kind === 'pitched' ? 'Ridge' : 'Roof', model.roof.kind === 'flat' && model.roof.assumed ? model.roof.base + ROOF_DEPTH : model.roof.top]);
  return list;
}

/** Height marks on the right side, pushed apart where levels are close. */
export function levels(s: Sheet, v: View, box: Bounds, list: [string, number][]): void {
  const x = v.xy(box.maxX, 0).x;
  let last = Infinity;
  for (const [name, h] of [...list].sort((a, b) => a[1] - b[1])) {
    const y = v.xy(0, -h).y;
    const ty = Math.min(y, last - 3.6);
    last = ty;
    s.pen.line({ x: x + 3, y }, { x: x + 9, y }, { width: 0.13, color: GREY });
    s.pen.line({ x: x + 9, y }, { x: x + 11, y: ty }, { width: 0.13, color: GREY });
    s.pen.poly([{ x: x + 11, y: ty }, { x: x + 12.4, y: ty - 1.4 }, { x: x + 9.6, y: ty - 1.4 }], { width: 0.13 }, '#ffffff');
    const sign = h > 0.004 ? '+' : h < -0.004 ? '-' : '±';
    s.pen.text(`${sign}${Math.abs(h).toFixed(3)}  ${name}`, { x: x + 13.5, y: ty + 0.2 }, { size: 2.1 });
  }
}
export const LEVEL_ROOM = 48;

// ---------------------------------------------------------------------------

export interface Cut {
  /** Plan point on the cutting plane, the way one looks, and across to the viewer's right. */
  at: Vec2;
  look: Vec2;
  u: Vec2;
  name: string;
}

/** Two cuts at right angles, each where it meets the most openings and stairs. */
export function chooseCuts(model: DrawingModel): Cut[] {
  const b = boundsOf(model.storeys.flatMap((s) => s.outlines.flat()));
  const stairs = model.storeys.flatMap((s) => s.devices.filter((d) => d.kind === 'stairs'));
  const best = (axis: 'x' | 'y'): number => {
    const [lo, hi] = axis === 'x' ? [b.minX, b.maxX] : [b.minY, b.maxY];
    let pick = (lo + hi) / 2;
    let score = -Infinity;
    for (let t = 0.12; t < 0.89; t += 0.02) {
      const c = lo + (hi - lo) * t;
      let n = -Math.abs(t - 0.5);
      for (const { floor } of model.storeys) {
        for (const w of floor.walls) {
          const flat = Math.abs(w.start[axis] - w.end[axis]) < 0.05;
          if (flat && Math.abs(w.start[axis] - c) < w.thickness / 2 + 0.15) n -= 4; // never along inside a wall
        }
        for (const o of floor.openings) {
          const w = floor.walls.find((x) => x.id === o.hostWallId);
          if (!w) continue;
          const p = add(w.start, scale(normalize(sub(w.end, w.start)), o.offset));
          if (Math.abs(p[axis] - c) < o.width / 2 - 0.1) n += 1;
        }
      }
      for (const d of stairs) if (Math.abs(d.at[axis] - c) < 0.4) n += 2;
      if (n > score + 1e-9) [pick, score] = [c, n];
    }
    return pick;
  };
  return [
    { at: { x: (b.minX + b.maxX) / 2, y: best('y') }, look: { x: 0, y: -1 }, u: { x: 1, y: 0 }, name: 'A' },
    { at: { x: best('x'), y: (b.minY + b.maxY) / 2 }, look: { x: -1, y: 0 }, u: { x: 0, y: -1 }, name: 'B' },
  ];
}

export function sectionBounds(model: DrawingModel, cut: Cut): Bounds {
  const xs = [...model.storeys.flatMap((s) => s.outlines.flat())].map((p) => dot(p, cut.u));
  const over = model.roof.kind === 'pitched' ? model.project.site.roof.overhang : 0.2;
  return { minX: Math.min(...xs) - over, maxX: Math.max(...xs) + over, minY: -Math.max(model.roof.top, 2), maxY: model.rules.structure.stripDepth + 0.1 };
}

const CUT = '#4a4d54';
const CONCRETE = '#a9adb4';

export function drawSection(s: Sheet, v: View, cut: Cut): void {
  const { model, pen } = s;
  const { u, look } = cut;
  const c = dot(cut.at, look);
  const box = (x0: number, x1: number, y0: number, y1: number): Vec2[] => [v.xy(x0, -y0), v.xy(x1, -y0), v.xy(x1, -y1), v.xy(x0, -y1)];
  /** Where the cutting plane passes through an outline, as pairs along u. */
  const through = (poly: Vec2[]): [number, number][] => {
    const xs = poly.flatMap((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const [da, db] = [dot(a, look) - c, dot(b, look) - c];
      return da > 0 !== db > 0 ? [dot(add(a, scale(sub(b, a), da / (da - db))), u)] : [];
    }).sort((a, b) => a - b);
    return xs.flatMap((x, i) => (i % 2 ? [] : [[x, xs[i + 1] ?? x] as [number, number]]));
  };
  const line = { width: 0.35 };
  const g = GROUND_Y;
  const b = sectionBounds(model, cut);

  // earth, then what stands in it
  pen.poly(box(b.minX - 0.8, b.maxX + 2 / v.k, -model.rules.structure.stripDepth - 0.05, g), null, '#f1ece4');
  const strips = (model.structure.get(model.storeys[0]?.floor.id) ?? []).filter((m) => m.kind === 'stripFooting');

  model.storeys.forEach((storey, level) => {
    const { floor } = storey;
    const y0 = floor.elevation;
    const last = level === model.storeys.length - 1;
    for (const [x0, x1] of storey.outlines.flatMap(through)) pen.poly(box(x0, x1, y0, y0 + floor.height), null, '#ffffff');
    // seen beyond the cut: doors and windows in walls that face us
    for (const f of storey.rooms.flatMap((r) => r.faces)) {
      const depth = dot(f.origin, look) - c;
      if (depth < 0.05 || Math.abs(dot(f.out, look)) < 0.9) continue;
      const hidden = floor.walls.some((w) => {
        const [a, e] = [w.start, w.end].map((p) => dot(p, look) - c);
        return Math.abs(a - e) < 0.05 && a > 0.05 && a < depth - 0.1 && overlap(w.start, w.end, f.wall.start, f.wall.end, u);
      });
      if (hidden) continue;
      const ends = [f.from, f.to].map((t) => dot(add(f.origin, scale(f.dir, t)), u));
      for (const x of ends) pen.line(v.xy(x, -y0), v.xy(x, -(y0 + floor.height)), { width: 0.1, color: PALE });
      for (const o of floor.openings) {
        if (o.hostWallId !== f.wall.id || o.offset < f.from || o.offset > f.to) continue;
        const x = dot(add(f.origin, scale(f.dir, o.offset)), u);
        pen.poly(box(x - o.width / 2, x + o.width / 2, y0 + o.sillHeight, y0 + o.sillHeight + o.height), { width: 0.13, color: GREY }, o.kind === 'window' ? '#eef4f8' : '#f7f5f1');
      }
    }
    const members = (model.structure.get(floor.id) ?? []).filter((m) => m.kind !== 'stripFooting' && !m.label?.includes('intel'));
    const where = (m: StructuralMember) => {
      const [p, q] = [m.from, m.to].map((e) => ({ d: dot({ x: e.x, y: e.z }, look) - c, x: dot({ x: e.x, y: e.z }, u), y: y0 + e.y }));
      const t = p.d / (p.d - q.d);
      return { p, q, cut: p.d > 0 !== q.d > 0 && Math.abs(p.d - q.d) > 0.5, x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
    };
    for (const m of members) {
      const { p, q, cut: passes } = where(m);
      if (!passes && Math.min(Math.abs(p.d), Math.abs(q.d)) < 3.1 && p.d > -0.1 && q.d > -0.1) drawMember(s, v, p, q, m.section, m.kind);
    }
    // cut slab, foundations and walls
    for (const [x0, x1] of storey.outlines.flatMap(through)) {
      pen.poly(box(x0, x1, y0 - SLAB, y0 - 0.02), line, CONCRETE);
      if (last && model.roof.kind === 'flat') {
        const top = y0 + floor.height;
        pen.poly(box(x0, x1, top, top + ROOF_DEPTH), line, CONCRETE);
        if (!model.roof.assumed) for (const x of [x0, x1 - 0.24]) pen.poly(box(x, x + 0.24, top, top + PARAPET), line, CUT);
      }
    }
    for (const w of floor.walls) {
      const n = perp(normalize(sub(w.end, w.start)));
      const [da, db] = [dot(w.start, look) - c, dot(w.end, look) - c];
      if (da > 0 === db > 0 && Math.min(Math.abs(da), Math.abs(db)) > 0.01) continue;
      const lean = Math.abs(dot(n, u));
      if (lean < 0.2) continue;
      const t = da / (da - db);
      const x = dot(add(w.start, scale(sub(w.end, w.start), t)), u);
      const half = w.thickness / 2 / lean;
      const strip = level === 0 && strips.find((m) => Math.hypot(m.from.x - w.start.x, m.from.z - w.start.y) < 0.02 && Math.hypot(m.to.x - w.end.x, m.to.z - w.end.y) < 0.02);
      if (strip) {
        const y = strip.from.y;
        pen.poly(box(x - half, x + half, y, y0 - 0.02), line, CUT);
        pen.poly(box(x - strip.section.w / 2, x + strip.section.w / 2, y - strip.section.d / 2, y + strip.section.d / 2), line, CONCRETE);
      }
      const o = floor.openings.find((q) => q.hostWallId === w.id && Math.abs(q.offset - t * wallLength(w)) < q.width / 2);
      const top = y0 + Math.min(w.height, floor.height + 0.001);
      const parts: [number, number][] = o ? [[y0, y0 + o.sillHeight], [y0 + o.sillHeight + o.height, top]] : [[y0, top]];
      for (const [p, q] of parts) if (q - p > 0.03) pen.poly(box(x - half, x + half, p, q), line, CUT);
      if (o) {
        const [p, q] = [y0 + o.sillHeight, y0 + o.sillHeight + o.height];
        if (o.kind !== 'opening') pen.poly(box(x - 0.03, x + 0.03, p, q), { width: 0.18 }, o.kind === 'window' ? '#dbe7ef' : '#ffffff');
        if (q < top - 0.2) pen.poly(box(x - half, x + half, q, Math.min(q + 0.2, top)), line, CONCRETE);
      }
    }
    for (const m of members) {
      const at = where(m);
      if (at.cut) iBeam(s, v, at.x, at.y, m.section.w, m.section.d);
    }
    s.labels.boxes.length = 0;
    for (const r of storey.rooms) {
      const span = through(r.boundary)[0];
      if (span && span[1] - span[0] > 0.8) {
        const w = (span[1] - span[0]) * v.k;
        const size = Math.min(2.6, (2.6 * (w - 2)) / Math.max(1, pen.width(r.name, 2.6)));
        const at = v.xy((span[0] + span[1]) / 2, -(y0 + floor.height * 0.62));
        const tw = pen.width(r.name, size) + 1;
        pen.rect({ x: at.x - tw / 2, y: at.y - size * 0.7, w: tw, h: size * 1.4 }, null, '#ffffff');
        pen.text(r.name, at, { size, align: 'center', valign: 'middle' });
      }
    }
    // clear height
    const x = v.xy(b.minX - 0.25, 0).x;
    pen.line({ x, y: v.xy(0, -y0).y }, { x, y: v.xy(0, -(y0 + floor.height)).y }, { width: 0.13 });
    for (const h of [y0, y0 + floor.height]) pen.line({ x: x - 0.9, y: v.xy(0, -h).y + 0.9 }, { x: x + 0.9, y: v.xy(0, -h).y - 0.9 }, { width: 0.3 });
    pen.text(dimText(floor.height, model.project.settings.units), { x: x - 0.9, y: v.xy(0, -(y0 + floor.height / 2)).y }, { size: 2.1, align: 'center', angle: 90 });
  });
  if (model.roof.kind === 'pitched') roofCut(s, v, cut, b);
  pen.line(v.xy(b.minX - 0.8, -g), v.xy(b.minX, -g), { width: 0.6 });
  pen.line(v.xy(b.maxX, -g), v.xy(b.maxX + 2 / v.k, -g), { width: 0.6 });
  levels(s, v, b, [...levelList(model), ['Underside of footing', -model.rules.structure.stripDepth]]);
}

/** The roof surface where the plane cuts it, with rafter depth, and the ceiling below. */
function roofCut(s: Sheet, v: View, cut: Cut, b: Bounds): void {
  const { model, pen } = s;
  const line: Vec2[] = [];
  const c = dot(cut.at, cut.look);
  for (let i = 0; i <= 240; i++) {
    const x = b.minX + ((b.maxX - b.minX) * i) / 240;
    const h = roofHeightAt(model.roof, add(scale(cut.u, x), scale(cut.look, c)));
    if (h !== null) line.push({ x, y: h });
  }
  if (line.length < 2) return;
  const depth = 0.2;
  pen.poly([...line.map((p) => v.xy(p.x, -p.y)), ...[...line].reverse().map((p) => v.xy(p.x, -(Math.max(p.y - depth, model.roof.base + 0.02))))], { width: 0.25 }, '#d9c7a8');
  const inner = model.storeys.at(-1)!.outlines.flat().map((p) => dot(p, cut.u));
  pen.poly([v.xy(Math.min(...inner), -model.roof.base), v.xy(Math.max(...inner), -model.roof.base), v.xy(Math.max(...inner), -(model.roof.base + 0.2)), v.xy(Math.min(...inner), -(model.roof.base + 0.2))], { width: 0.18 }, '#f3e2b8');
}

function iBeam(s: Sheet, v: View, x: number, y: number, w: number, d: number): void {
  const p = v.xy(x - w / 2, -(y + d / 2));
  const [bw, bh] = [w * v.k, d * v.k];
  const t = Math.max(0.3, bh * 0.08);
  for (const r of [{ x: p.x, y: p.y, w: bw, h: t }, { x: p.x, y: p.y + bh - t, w: bw, h: t }, { x: p.x + bw / 2 - t / 2, y: p.y, w: t, h: bh }]) s.pen.rect(r, null, INK);
}

/** A member seen from the side; trusses with their web. */
export function drawMember(s: Sheet, v: View, p: { x: number; y: number }, q: { x: number; y: number }, section: { shape: string; w: number; d: number }, kind: string): void {
  const l = Math.hypot(q.x - p.x, q.y - p.y);
  if (l < 0.02) return;
  const n = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
  const at = (t: number, k: number) => v.xy(p.x + (q.x - p.x) * t + n.x * k, -(p.y + (q.y - p.y) * t + n.y * k));
  const h = (kind === 'column' || kind === 'footing' ? section.w : section.d) / 2;
  if (section.shape === 'truss') {
    const thin = { width: 0.25, color: '#40434a' };
    s.pen.line(at(0, h), at(1, h), thin);
    s.pen.line(at(0, -h), at(1, -h), thin);
    const m = Math.max(2, Math.round(l / (section.d * 1.2)));
    for (let i = 0; i < m; i++) s.pen.line(at(i / m, i % 2 ? h : -h), at((i + 1) / m, i % 2 ? -h : h), { width: 0.15, color: GREY });
  } else s.pen.poly([at(0, -h), at(1, -h), at(1, h), at(0, h)], { width: 0.18, color: '#40434a' }, kind === 'footing' ? CONCRETE : '#e3e5e8');
}

function overlap(a: Vec2, b: Vec2, c: Vec2, d: Vec2, u: Vec2): boolean {
  const [p, q, r, s] = [a, b, c, d].map((x) => dot(x, u));
  return Math.min(Math.max(p, q), Math.max(r, s)) - Math.max(Math.min(p, q), Math.min(r, s)) > 0.3;
}

/** Cutting plane marks on the floor plans. */
export function cutMarks(s: Sheet, v: View, model: DrawingModel, cuts: Cut[], away: number): void {
  const b = boundsOf(model.storeys.flatMap((x) => x.outlines.flat()));
  for (const { at, look, u, name } of cuts) {
    const half = Math.abs(u.x) > 0.5 ? (b.maxX - b.minX) / 2 : (b.maxY - b.minY) / 2;
    for (const k of [-1, 1]) {
      const e = v.p(add(at, scale(u, k * half)));
      const p = { x: e.x + u.x * k * away, y: e.y + u.y * k * away };
      s.pen.line({ x: p.x - u.x * k * 5, y: p.y - u.y * k * 5 }, p, { width: 0.5, dash: [3, 1] });
      const t = { x: p.x + u.x * k * 3.2, y: p.y + u.y * k * 3.2 };
      s.pen.poly([{ x: t.x + look.x * 4.6, y: t.y + look.y * 4.6 }, { x: t.x + u.x * 2.6, y: t.y + u.y * 2.6 }, { x: t.x - u.x * 2.6, y: t.y - u.y * 2.6 }], null, INK);
      s.pen.circle(t, 2.6, { width: 0.25 }, '#ffffff');
      s.pen.text(name, t, { size: 3, bold: true, align: 'center', valign: 'middle' });
      s.labels.block({ x: t.x - 5, y: t.y - 5, w: 10, h: 10 });
    }
  }
}


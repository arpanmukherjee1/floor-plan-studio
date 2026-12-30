import { getCatalogItem } from '../../catalog/registry';
import { polygonCentroid } from '../../geometry/rooms';
import { formatArea, formatLength } from '../../geometry/units';
import { doorStyle, goesUp, openingCenter } from '../../geometry/openings';
import { add, dot, normalize, perp, scale as times, sub } from '../../geometry/vec';
import { wallConnections, wallLength, wallQuad } from '../../geometry/walls';
import { itemFootprint } from '../../render2d/itemFootprint';
import { itemSymbol, symbolLayer } from '../../render2d/symbols/itemSymbol';
import { boundsOf, type Bounds } from '../../site/geometry/polygon';
import { underRoof, type Storey } from '../../services/house';
import type { Id, Opening, Units, Vec2, Wall } from '../../types/model';
import type { DrawingModel } from '../model';
import type { Rect, View } from './paper';
import { GREY, INK, PALE } from './pen';
import type { Sheet } from './sheet';

/** The floor plan underneath every drawing: walls, doors, windows, furniture, room names and dimensions. */

export const storeyBounds = (s: Storey): Bounds => boundsOf([...s.outlines.flat(), ...s.floor.walls.flatMap((w) => [w.start, w.end])]);

export interface PlanStyle {
  /** Fill of cut walls. */
  wall?: string;
  /** Another fill per wall, e.g. the load-bearing ones. */
  wallFill?: (id: Id) => string;
  furniture?: false | 'full' | 'faint';
  /** Line colour of doors and windows. */
  ink?: string;
}

export function drawPlan(s: Sheet, v: View, storey: Storey, style: PlanStyle = {}): void {
  const { pen } = s;
  const { floor } = storey;
  const ink = style.ink ?? INK;
  if (style.furniture !== false) drawFurniture(s, v, storey, style.furniture === 'faint' ? '#c9ccd2' : '#8d929b');
  const flags = wallConnections(floor.walls);
  for (const w of floor.walls) {
    const q = wallQuad(w, flags.get(w.id)!);
    const poly = [0, 2, 4, 6].filter((i) => i < q.length).map((i) => v.xy(q[i], q[i + 1]));
    pen.poly(poly, null, style.wallFill?.(w.id) ?? style.wall ?? '#4a4d54');
  }
  for (const o of floor.openings) {
    const w = floor.walls.find((x) => x.id === o.hostWallId);
    if (w) drawOpening(s, v, w, o, ink);
  }
}

/** Keeps labels off the walls. Long walls are many small boxes, so slanted ones don't block a whole corner. */
export function blockWalls(s: Sheet, v: View, storey: Storey): void {
  for (const w of storey.floor.walls) {
    const n = Math.max(1, Math.ceil((wallLength(w) * v.k) / 4));
    for (let i = 0; i <= n; i++) {
      const p = v.xy(w.start.x + ((w.end.x - w.start.x) * i) / n, w.start.y + ((w.end.y - w.start.y) * i) / n);
      const r = Math.max(0.6, (w.thickness * v.k) / 2);
      s.labels.block({ x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r });
    }
  }
}

function drawOpening(s: Sheet, v: View, w: Wall, o: Opening, ink: string): void {
  const { pen } = s;
  const c = openingCenter(w, o.offset);
  const d = normalize(sub(w.end, w.start));
  const n = perp(d);
  const at = (a: number, b: number) => v.p(add(c, add(times(d, a), times(n, b))));
  const [h, t] = [o.width / 2, w.thickness / 2];
  pen.poly([at(-h, -t - 0.01), at(h, -t - 0.01), at(h, t + 0.01), at(-h, t + 0.01)], null, '#ffffff');
  const thin = { width: 0.18, color: ink };
  pen.line(at(-h, -t), at(-h, t), thin);
  pen.line(at(h, -t), at(h, t), thin);
  if (o.kind === 'window') {
    for (const b of [-t, -t * 0.15, t * 0.15, t]) pen.line(at(-h, b), at(h, b), { ...thin, width: 0.13 });
  } else if (o.kind === 'opening') {
    for (const b of [-t, t]) pen.line(at(-h, b), at(h, b), { ...thin, dash: [1, 0.8] });
  } else if (goesUp(doorStyle(o))) {
    // shut curtain, and dashed where it hangs when it is up
    pen.line(at(-h, 0), at(h, 0), { ...thin, width: 0.3 });
    const side = o.flipFacing ? -1 : 1;
    pen.path([at(-h, side * t), at(-h, side * (t + 0.6)), at(h, side * (t + 0.6)), at(h, side * t)], { width: 0.1, color: ink, dash: [1, 0.8] });
  } else if (o.style === 'sliding' || o.style === 'barn' || (!o.style && o.width >= 1.6)) {
    const mid = o.width * 0.04;
    pen.poly([at(-h, 0), at(mid, 0), at(mid, 0.05), at(-h, 0.05)], thin, '#ffffff');
    pen.poly([at(-mid, -0.05), at(h, -0.05), at(h, 0), at(-mid, 0)], thin, '#ffffff');
  } else {
    // hinge at the wall's start and opening to its left unless flipped, as in the editor
    const hinge = o.flipHinge ? 1 : -1;
    const out = o.flipFacing ? -1 : 1;
    const corner = { a: hinge * h, b: out * t };
    pen.poly([at(corner.a, corner.b), at(corner.a, corner.b + out * o.width), at(corner.a - hinge * 0.04, corner.b + out * o.width), at(corner.a - hinge * 0.04, corner.b)], thin, '#ffffff');
    const arc = Array.from({ length: 13 }, (_, i) => {
      const f = (i / 12) * (Math.PI / 2);
      return at(corner.a - hinge * o.width * Math.sin(f), corner.b + out * o.width * Math.cos(f));
    });
    pen.path(arc, { width: 0.1, color: ink });
  }
}

export function drawFurniture(s: Sheet, v: View, storey: Storey, color: string, outside = false): void {
  const { project } = s.model;
  const list = storey.floor.items
    .map((it) => ({ it, def: it.source.kind === 'catalog' ? getCatalogItem(it.source.catalogItemId) : undefined }))
    .filter(({ it, def }) => def?.mount !== 'ceiling' && def?.category !== 'decor' && (outside || underRoof(storey, { x: it.transform.position.x, y: it.transform.position.z })))
    .sort((a, b) => symbolLayer(a.def) - symbolLayer(b.def));
  for (const { it, def } of list) {
    const { w, d } = itemFootprint(it, project);
    const { position: p, rotationY } = it.transform;
    s.pen.marks(itemSymbol(def, w, d).map((m) => ({ d: m.d })), v.xy(p.x, p.z), rotationY, v.k, { width: 0.1, color });
  }
}

export const area = (m2: number, units: Units): string => formatArea(m2, units).replace(/(\.\d)\d/, '$1');

/** Name, area and clear size of every room. */
export function roomLabels(s: Sheet, v: View, storey: Storey, o: { size?: number; detail?: boolean; color?: string } = {}): void {
  const { units } = s.model.project.settings;
  const size = o.size ?? 2.8;
  for (const r of storey.rooms) {
    const b = boundsOf(r.boundary);
    const inner = (l: number) => formatLength(Math.max(0, l - 0.18), units);
    const text = [r.name, ...(o.detail ? [area(r.area, units), `${inner(b.maxX - b.minX)} x ${inner(b.maxY - b.minY)}`] : [])];
    const w = Math.max(...text.map((t, i) => s.pen.width(t, i ? size * 0.8 : size, !i))) + 1;
    const h = size * (text.length === 1 ? 1.2 : 3.6);
    const c = v.p(r.centre);
    const place = s.labels.place(c, w, h, [{ x: 0, y: 0 }, { x: 0, y: h }, { x: 0, y: -h }], bounds(v, b));
    // small rooms: rather over the furniture than not at all
    const at = place ? { x: place.x + w / 2, y: place.y } : { x: v.p(polygonCentroid(r.boundary)).x, y: c.y - h / 2 };
    if (o.detail) s.pen.rect({ x: at.x - w / 2, y: at.y, w, h }, null, '#ffffff');
    text.forEach((t, i) => s.pen.text(t, { x: at.x, y: at.y + size * (i ? 1.75 + (i - 1) * 1.05 : 0.8) }, { size: i ? size * 0.8 : size, bold: !i, align: 'center', color: i ? GREY : (o.color ?? INK) }));
  }
}

const bounds = (v: View, b: Bounds): Rect => {
  const p = v.xy(b.minX, b.minY);
  return { x: p.x, y: p.y, w: (b.maxX - b.minX) * v.k, h: (b.maxY - b.minY) * v.k };
};

/** Whole millimetres, or feet and inches. */
export const dimText = (m: number, units: Units): string => (units === 'imperial' ? formatLength(m, units) : `${Math.round(m * 1000)}`);

/** A row of dimensions between positions along x or y (metres), with its line at `at` (mm on paper). */
export function dimChain(s: Sheet, v: View, axis: 'x' | 'y', stops: number[], at: number, from?: number): void {
  const { pen } = s;
  const list = [...new Set(stops.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 0.02);
  if (list.length < 2) return;
  const pt = (m: number, off = 0): Vec2 => (axis === 'x' ? { x: v.xy(m, 0).x, y: at + off } : { x: at + off, y: v.xy(0, m).y });
  const thin = { width: 0.13, color: '#40434a' };
  pen.line(pt(list[0], 0), pt(list.at(-1)!, 0), thin);
  const inward = from === undefined ? 0 : Math.sign(from - at);
  let raised = false;
  list.forEach((m, i) => {
    const p = pt(m);
    // the usual slanted tick
    pen.line({ x: p.x - 0.9, y: p.y + 0.9 }, { x: p.x + 0.9, y: p.y - 0.9 }, { width: 0.3 });
    if (inward) pen.line(pt(m, -inward * 1.2), pt(m, inward * Math.max(0, Math.abs(from! - at) - 1.5)), { width: 0.08, color: PALE });
    if (!i) return;
    const text = dimText(m - list[i - 1], s.model.project.settings.units);
    const size = 2.1;
    const w = pen.width(text, size);
    const room = (m - list[i - 1]) * v.k;
    const mid = pt((m + list[i - 1]) / 2);
    // too narrow for its number: lift every other one above its neighbours
    raised = room < w + 0.8 ? !raised : false;
    const off = raised ? 3.1 : 0.8;
    if (axis === 'x') pen.text(text, { x: mid.x, y: mid.y - off }, { size, align: 'center' });
    else pen.text(text, { x: mid.x - off, y: mid.y }, { size, align: 'center', angle: 90 });
  });
  const [a, b] = [pt(list[0]), pt(list.at(-1)!)];
  s.labels.block(axis === 'x' ? { x: a.x - 2, y: at - 5, w: b.x - a.x + 4, h: 6 } : { x: at - 5, y: a.y - 2, w: 6, h: b.y - a.y + 4 });
}

/** Rows on all four sides: openings nearest to the wall, then the walls, then the whole length. */
export function dimensions(s: Sheet, v: View, storey: Storey, box: Bounds = storeyBounds(storey)): void {
  const { floor, outside } = storey;
  const top = v.xy(box.minX, box.minY);
  const low = v.xy(box.maxX, box.maxY);
  const sides = [
    { axis: 'x' as const, out: { x: 0, y: -1 }, edge: top.y, dir: -1 },
    { axis: 'x' as const, out: { x: 0, y: 1 }, edge: low.y, dir: 1 },
    { axis: 'y' as const, out: { x: -1, y: 0 }, edge: top.x, dir: -1 },
    { axis: 'y' as const, out: { x: 1, y: 0 }, edge: low.x, dir: 1 },
  ];
  for (const { axis, out, edge, dir } of sides) {
    const along = (p: Vec2) => (axis === 'x' ? p.x : p.y);
    const [lo, hi] = axis === 'x' ? [box.minX, box.maxX] : [box.minY, box.maxY];
    const near = axis === 'x' ? (dir < 0 ? box.minY : box.maxY) : dir < 0 ? box.minX : box.maxX;
    const faces = outside.filter((f) => dot(f.out, out) > 0.99);
    const cuts = floor.openings.flatMap((o) => {
      const f = faces.find((x) => x.wall.id === o.hostWallId && o.offset > x.from - 0.1 && o.offset < x.to + 0.1);
      if (!f) return [];
      const a = along(openingCenter(f.wall, o.offset));
      return [a - o.width / 2, a + o.width / 2];
    });
    // walls that end on this side of the building
    const walls = floor.walls.flatMap((w) => {
      const d = normalize(sub(w.end, w.start));
      if (Math.abs(dot(d, out)) < 0.99) return [];
      const reach = [w.start, w.end].some((p) => Math.abs((axis === 'x' ? p.y : p.x) - near) < 0.4);
      return reach ? [along(w.start) - w.thickness / 2, along(w.start) + w.thickness / 2] : [];
    });
    const rows = [...(cuts.length ? [[lo, ...cuts, hi]] : []), ...(walls.length > 4 ? [[lo, ...walls, hi]] : []), [lo, hi]];
    // rows on the top and left need room for the text between them and the wall
    rows.forEach((stops, i) => dimChain(s, v, axis, stops, edge + dir * (8 + i * 7), edge));
  }
}

export const DIM_ROOM = 26;

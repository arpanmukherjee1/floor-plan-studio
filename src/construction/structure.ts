import { dist, dot, lerp, normalize, perp, rotate, sub } from '../geometry/vec';
import { wallLength } from '../geometry/walls';
import { boundsOf, clipHalfPlane, mainAngle } from '../site/geometry/polygon';
import type { Id, Opening, StructuralMember, Vec2, Vec3, Wall } from '../types/model';
import type { CodeRules } from '../services/codes';
import type { House, RoomInfo, Storey } from '../services/house';

/**
 * A first structural layout by rules of thumb: which walls carry, strip footings, lintels, and beams where a room is wider
 * than joists or a slab can span. It gives the engineer something to check; it is not a calculation.
 */


/** Up to this span a slab or joists go from wall to wall. */
const LONG = 1.02;

const v3 = (p: Vec2, y: number): Vec3 => ({ x: r3(p.x), y: r3(y), z: r3(p.y) });
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export interface Span {
  room: RoomInfo;
  /** Unit vector the joists or slab strips run in: across the narrow side. */
  dir: Vec2;
  length: number;
  /** Beams that cut the span, as offsets across the room, m. */
  beams: [Vec2, Vec2][];
}

/** Shortest way across each room, and beams at its thirds or halves when that is too far. */
export function spansOf(storey: Storey, rules: CodeRules): Span[] {
  return storey.rooms.map((room) => {
    const angle = mainAngle(room.boundary);
    const local = room.boundary.map((p) => rotate(p, -angle));
    const b = boundsOf(local);
    const [w, h] = [b.maxX - b.minX, b.maxY - b.minY];
    const across = w < h; // joists run along u
    const length = Math.min(w, h);
    const long = Math.max(w, h);
    const beams: [Vec2, Vec2][] = [];
    const stops = across ? [b.minY, b.maxY] : [b.minX, b.maxX];
    const framed = storey.floor.structure?.some((m) => m.kind === 'truss' || m.kind === 'beam' || m.kind === 'column');
    if (length > rules.structure.joistSpan * LONG && !framed) {
      // beams over the short side, at equal steps along the long one; joists then run between the beams
      const n = Math.ceil(long / rules.structure.joistSpan) - 1;
      for (let i = 1; i <= Math.max(1, n); i++) {
        const t = i / (Math.max(1, n) + 1);
        const even = across ? b.minY + h * t : b.minX + w * t;
        // rather beside a window than on its lintel, as long as the joists still reach
        const slack = Math.min(1.5, Math.max(0, rules.structure.joistSpan * 1.12 - long / (Math.max(1, n) + 1)));
        const at = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5].map((k) => even + (k * slack) / 5).find((x) => !over(storey, room, angle, across, x)) ?? even;
        const cut = across ? [{ s: (p: Vec2) => p.y - at + 0.005 }, { s: (p: Vec2) => at + 0.005 - p.y }] : [{ s: (p: Vec2) => p.x - at + 0.005 }, { s: (p: Vec2) => at + 0.005 - p.x }];
        const strip = cut.reduce((poly, { s }) => clipHalfPlane(poly, s), local);
        if (strip.length < 2) continue;
        const s = boundsOf(strip);
        stops.push(at);
        const ends: [Vec2, Vec2] = across ? [{ x: s.minX, y: at }, { x: s.maxX, y: at }] : [{ x: at, y: s.minY }, { x: at, y: s.maxY }];
        beams.push(ends.map((p) => rotate(p, angle)) as [Vec2, Vec2]);
      }
    }
    const along = beams.length ? !across : across;
    return { room, dir: rotate(along ? { x: 1, y: 0 } : { x: 0, y: 1 }, angle), length: beams.length ? Math.max(...stops.sort((p, q) => p - q).map((x, i) => (i ? x - stops[i - 1] : 0))) : length, beams };
  });
}

/** Does a beam at this place end over a door or window? */
function over(storey: Storey, room: RoomInfo, angle: number, across: boolean, at: number): boolean {
  return room.faces.some((f) => storey.floor.openings.some((o) => {
    if (o.hostWallId !== f.wall.id || o.offset < f.from || o.offset > f.to) return false;
    const [p, q] = [o.offset - o.width / 2, o.offset + o.width / 2].map((t) => rotate(lerp(f.wall.start, f.wall.end, t / wallLength(f.wall)), -angle)).map((x) => (across ? x.y : x.x));
    return Math.abs(p - q) > 0.3 && at > Math.min(p, q) - 0.2 && at < Math.max(p, q) + 0.2;
  }));
}

/** Outside walls carry; so do thick inner walls, and thin ones that rooms rest on from both sides. */
export function loadBearing(storey: Storey): Set<Id> {
  const out = new Set<Id>();
  for (const w of storey.floor.walls) {
    if (storey.outside.some((f) => f.wall === w) || w.thickness >= 0.14) out.add(w.id);
    else if (w.thickness >= 0.1 && wallLength(w) > 3) {
      // needed when taking it out would leave a span over 5 m
      const n = perp(normalize(sub(w.end, w.start)));
      const sides = storey.rooms.filter((r) => r.faces.some((f) => f.wall === w)).map((r) => {
        const across = r.boundary.map((p) => dot(p, n));
        return Math.max(...across) - Math.min(...across);
      });
      if (sides.length > 1 && sides.reduce((a, b) => a + b, 0) > 5) out.add(w.id);
    }
  }
  return out;
}

const depthFor = (span: number): number => Math.max(0.2, Math.ceil((span / 18) / 0.025) * 0.025);

export function lintelOf(w: Wall, o: Opening, rules: CodeRules): StructuralMember {
  const bearing = o.width > 1.5 ? rules.structure.bearing + 0.05 : rules.structure.bearing;
  const steel = o.width > 2.4;
  const d = steel ? Math.max(0.2, depthFor(o.width)) : o.width > 1.5 ? 0.215 : 0.15;
  const l = wallLength(w);
  const at = (a: number) => lerp(w.start, w.end, Math.min(1, Math.max(0, a / l)));
  const y = o.sillHeight + o.height + d / 2;
  return {
    id: '', kind: 'beam', from: v3(at(o.offset - o.width / 2 - bearing), y), to: v3(at(o.offset + o.width / 2 + bearing), y),
    section: { shape: steel ? 'I' : 'rect', w: Math.min(w.thickness - 0.02, steel ? 0.15 : 0.25), d: r3(d) }, materialId: steel ? 'mat.metal.steel' : 'mat.stone.concrete',
    label: steel ? 'Steel lintel' : 'Lintel', auto: true,
  };
}

/** Members for one storey. Footings only under the lowest one. */
export function proposeStructure(house: House, storey: Storey, rules: CodeRules): StructuralMember[] {
  const out: Omit<StructuralMember, 'id'>[] = [];
  const { floor } = storey;
  const s = rules.structure;
  const carrying = loadBearing(storey);
  if (storey === house.ground)
    for (const w of floor.walls) {
      if (!carrying.has(w.id)) continue;
      const width = Math.max(s.stripWidth * (house.storeys.length > 2 ? 1.3 : 1), w.thickness + 0.3);
      const y = -s.stripDepth + s.stripThickness / 2;
      out.push({ kind: 'stripFooting', from: v3(w.start, y), to: v3(w.end, y), section: { shape: 'rect', w: r3(width), d: s.stripThickness }, materialId: 'mat.stone.concrete', label: 'Strip footing', auto: true });
    }
  for (const o of floor.openings) {
    const w = floor.walls.find((x) => x.id === o.hostWallId);
    if (w && o.sillHeight + o.height < w.height - 0.05) out.push(lintelOf(w, o, rules));
  }
  for (const span of spansOf(storey, rules))
    for (const [a, b] of span.beams) {
      const l = dist(a, b);
      const d = depthFor(l);
      // the top flush with the slab or joists it carries; deep beams show below the ceiling
      const y = floor.height + 0.2 - d / 2;
      const wide = l > 12;
      out.push({ kind: wide ? 'truss' : 'beam', from: v3(a, y), to: v3(b, y), section: { shape: wide ? 'truss' : 'I', w: 0.15, d: r3(d) }, materialId: 'mat.metal.steel', label: wide ? 'Steel truss' : 'Steel beam', auto: true });
    }
  return out.map((m, i) => ({ ...m, id: `${floor.id}.m.${i + 1}` }));
}

/** Own members where a storey has any, a proposal where it has none. */
export function withStructure(house: House, rules: CodeRules): Map<Id, StructuralMember[]> {
  return new Map(house.storeys.map((s) => [s.floor.id, s.floor.structure?.length ? completeFrame(house, s, rules) : proposeStructure(house, s, rules)]));
}

/** A frame drawn by hand or by a template still needs pads under its columns. */
function completeFrame(house: House, storey: Storey, rules: CodeRules): StructuralMember[] {
  const own = storey.floor.structure!;
  if (storey !== house.ground || own.some((m) => m.kind === 'footing' || m.kind === 'stripFooting')) return own;
  const proposal = proposeStructure(house, storey, rules).filter((m) => m.kind === 'stripFooting');
  const pads = own.filter((m) => m.kind === 'column').map((c, i): StructuralMember => ({
    id: `${storey.floor.id}.pad.${i + 1}`, kind: 'footing', from: { ...c.from, y: -rules.structure.stripDepth - 0.5 }, to: { ...c.from, y: -rules.structure.stripDepth },
    section: { shape: 'rect', w: 1.8, d: 1.8 }, materialId: 'mat.stone.concrete', label: 'Pad footing', auto: true,
  }));
  return [...own, ...pads, ...proposal];
}

export const memberLength = (m: StructuralMember): number => Math.hypot(m.to.x - m.from.x, m.to.y - m.from.y, m.to.z - m.from.z);

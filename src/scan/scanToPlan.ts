import { DEFAULT_DIMS } from '../geometry/openings';
import { detectRooms } from '../geometry/rooms';
import { closestPointOnSegment, dist, dot, round2 } from '../geometry/vec';
import { newId } from '../lib/id';
import type { Vec2 } from '../types/model';
import { closestFinish, closestFloor, isSamePaint, medianColor, ScanPaints, toHex, whiteBalance, type Rgb } from './convert/finishes';
import { findFurniture, insidePolygon } from './convert/furniture';
import { findLevels, findSquareRotation } from './convert/levels';
import { findOpenings, type FoundOpening } from './convert/openings';
import { levelSamples, sampleSurface, type SurfaceSamples } from './convert/surfaceSamples';
import { findWallFaces, type WallFace } from './convert/wallFaces';
import { buildWalls, isIsolated, pointAt, wallConfidence, type FoundWall } from './convert/walls';
import type { DraftOpening, DraftWall, PlanDraft, RoomScan, ScanMarker, ScanPlacement } from './types';

/**
 * Scan -> editable plan: walls, doors, windows, furniture, height and colours. Pure (no DOM, no three.js).
 * The steps live in convert/; each works on evenly spread surface samples turned square to the plan.
 */

const DEFAULT_CEILING = 2.6;
const INCLUDE_FROM = 0.5; // less certain finds start switched off

export function scanToPlan(scan: RoomScan): PlanDraft {
  const samples = sampleSurface(scan.mesh);
  const rotation = findSquareRotation(samples);
  const { floorY, ceilingY } = findLevels(samples);
  levelSamples(samples, rotation, floorY);
  const ceiling = ceilingY === undefined ? undefined : ceilingY - floorY;
  const height = round2(ceiling ?? DEFAULT_CEILING, 2);
  const toLevel = levelling(rotation, floorY);
  const markers = scan.markers.map((m): ScanMarker => ({ ...m, position: toLevel(m.position) }));

  const found = buildWalls(findWallFaces(samples, ceiling));
  const openings = findOpenings(samples, found, height, scan.sightLines && mapLines(scan.sightLines, toLevel));

  // move everything so the plan starts at the origin, corner of the outermost wall centrelines
  const ends = found.flatMap((w) => [pointAt(w, w.from), pointAt(w, w.to)]);
  const shift = { x: -Math.min(0, ...ends.map((p) => p.x)), y: -Math.min(0, ...ends.map((p) => p.y)) };
  if (ends.length) {
    shift.x = -Math.min(...ends.map((p) => p.x));
    shift.y = -Math.min(...ends.map((p) => p.y));
  }
  const move = (p: Vec2): Vec2 => ({ x: round2(p.x + shift.x), y: round2(p.y + shift.y) });

  const colours = scanColours(samples, found, height);
  const wallOf = new Map<FoundWall, DraftWall>();
  for (const w of found) {
    const confidence = wallConfidence(w);
    wallOf.set(w, {
      id: newId(),
      start: move(pointAt(w, w.from)),
      end: move(pointAt(w, w.to)),
      thickness: w.thickness,
      measuredThickness: w.measured,
      // along = perp(normal), so the wall's left side faces -normal
      leftMaterialId: colours.paintOf(w, -1),
      rightMaterialId: colours.paintOf(w, 1),
      confidence,
      include: confidence >= INCLUDE_FROM && !(found.length > 3 && isIsolated(w, found)),
    });
  }
  const walls = [...wallOf.values()];
  const rooms = detectRooms(walls.filter((w) => w.include).map((w) => ({ ...w, height }))).map((r) => r.boundary);
  for (const m of markers) {
    m.position[0] += shift.x;
    m.position[2] += shift.y;
  }
  for (let i = 0; i < samples.count; i++) {
    samples.position[i * 3] += shift.x;
    samples.position[i * 3 + 2] += shift.y;
  }
  const items = findFurniture(samples, walls, rooms, height, markers.filter((m) => m.kind === 'furniture'));

  return {
    walls,
    openings: applyMarkers(openings.map((o) => draftOpening(o, wallOf.get(o.wall)!, height)), walls, markers),
    items: items.map(({ color, ...i }) => ({
      ...i,
      id: newId(),
      include: i.confidence >= INCLUDE_FROM,
      finish: closestFinish(i.catalogItemId, color && colours.balance(color)),
    })),
    height,
    heightMeasured: ceiling !== undefined,
    floorMaterialId: closestFloor(colours.floor),
    roomFloors: colours.color ? rooms.map((boundary) => roomFloor(samples, boundary, colours.balance, colours.floor)) : [],
    floorColor: colours.floor && toHex(colours.floor),
    wallColor: colours.wall && toHex(colours.wall),
    paints: colours.paints,
    placement: { offset: { x: shift.x, y: -floorY, z: shift.y }, rotation, scale: 1 },
    warnings: warnings(walls, rooms, ceiling),
  };
}

function roomFloor({ count, position: P, normal: N, color }: SurfaceSamples, boundary: Vec2[], balance: (c: Rgb) => Rgb, usual: Rgb | undefined) {
  const on: number[] = [];
  for (let i = 0; i < count; i++)
    if (N[i * 3 + 1] > 0.85 && Math.abs(P[i * 3 + 1]) < 0.05 && insidePolygon({ x: P[i * 3], y: P[i * 3 + 2] }, boundary)) on.push(i);
  const c = medianColor(color, on);
  // any scanned floor point well inside identifies the room, whatever its shape
  const middle = on[on.length >> 1];
  const at = middle === undefined ? boundary[0] : { x: P[middle * 3], y: P[middle * 3 + 2] };
  return { at, materialId: closestFloor(c ? balance(c) : usual) };
}

function warnings(walls: DraftWall[], rooms: Vec2[][], ceiling: number | undefined): string[] {
  const out: string[] = [];
  if (!walls.length) out.push('No walls were found. Scan again and look at every wall from top to bottom.');
  else if (!rooms.length) out.push('The walls do not close into a room yet. Drag the open ends together, or fix them later in the plan.');
  if (ceiling === undefined) out.push(`The ceiling was not scanned, so its height is set to ${DEFAULT_CEILING} m. Change it if you know better.`);
  return out;
}

/** Where a scan-space point lands on the plan (x, height, y). */
export function scanToPlanPoint([x, y, z]: readonly number[], { offset, rotation, scale }: ScanPlacement): [number, number, number] {
  const c = Math.cos(rotation) * scale;
  const s = Math.sin(rotation) * scale;
  return [c * x - s * z + offset.x, y * scale + offset.y, s * x + c * z + offset.z];
}

const levelling = (rotation: number, floorY: number) => (p: readonly number[]) =>
  scanToPlanPoint(p, { offset: { x: 0, y: -floorY, z: 0 }, rotation, scale: 1 });

function mapLines(lines: Float32Array, map: (p: readonly number[]) => [number, number, number]): Float32Array {
  const out = new Float32Array(lines.length);
  for (let i = 0; i < lines.length; i += 3) out.set(map([lines[i], lines[i + 1], lines[i + 2]]), i);
  return out;
}

function scanColours({ count, position: P, normal: N, color }: SurfaceSamples, walls: FoundWall[], ceiling: number) {
  const pick = (test: (i: number) => boolean) => (color ? Array.from({ length: count }, (_, i) => i).filter(test) : []);
  const balance = whiteBalance(medianColor(color, pick((i) => N[i * 3 + 1] < -0.85 && P[i * 3 + 1] > ceiling - 0.08)));
  const balanced = (members: number[]) => {
    const c = medianColor(color, members);
    return c && balance(c);
  };
  const upright = pick((i) => Math.abs(N[i * 3 + 1]) < 0.35 && P[i * 3 + 1] > 1);
  const faceColour = (f: WallFace) =>
    upright.filter((i) => {
      const u = P[i * 3] * f.along.x + P[i * 3 + 2] * f.along.y;
      const near = Math.abs(P[i * 3] * f.normal.x + P[i * 3 + 2] * f.normal.y - f.d) < 0.04;
      return near && u > f.from && u < f.to && N[i * 3] * f.normal.x + N[i * 3 + 2] * f.normal.y > 0.7;
    });
  const members = new Map(walls.flatMap((w) => w.faces).map((f) => [f, faceColour(f)]));
  const wall = balanced([...members.values()].flat());
  const paints = new ScanPaints();
  return {
    color,
    balance,
    wall,
    paints: paints.made,
    floor: balanced(pick((i) => N[i * 3 + 1] > 0.85 && Math.abs(P[i * 3 + 1]) < 0.05)),
    /** Paint of one side of a wall: the common wall paint unless the hue is clearly different. */
    paintOf: (w: FoundWall, side: 1 | -1) => {
      const faces = w.faces.filter((f) => Math.sign(dot(f.normal, w.normal)) === side);
      const c = balanced(faces.flatMap((f) => members.get(f)!));
      return paints.match(c && wall && isSamePaint(c, wall) ? wall : c);
    },
  };
}

function draftOpening(o: FoundOpening, wall: DraftWall, height: number): DraftOpening {
  const width = Math.round((o.to - o.from) * 20) / 20;
  const sillHeight = Math.round(o.bottom * 20) / 20;
  return {
    id: newId(),
    wallId: wall.id,
    kind: o.kind,
    offset: round2((o.from + o.to) / 2 - o.wall.from),
    width,
    height: round2(Math.min(height - sillHeight, Math.round((o.top - o.bottom) * 20) / 20)),
    sillHeight,
    confidence: o.confidence,
    include: o.confidence >= INCLUDE_FROM,
  };
}

/** Doors and windows the user pointed out beat anything detected. */
function applyMarkers(openings: DraftOpening[], walls: DraftWall[], markers: ScanMarker[]): DraftOpening[] {
  const out = openings.map((o) => ({ ...o }));
  for (const m of markers) {
    if (m.kind !== 'door' && m.kind !== 'window') continue;
    const p = { x: m.position[0], y: m.position[2] };
    let best: { wall: DraftWall; offset: number; gap: number } | null = null;
    for (const wall of walls) {
      const { point, t } = closestPointOnSegment(p, wall.start, wall.end);
      const gap = dist(p, point);
      if (gap < 0.6 && (!best || gap < best.gap)) best = { wall, offset: t * dist(wall.start, wall.end), gap };
    }
    if (!best) continue;
    const { wall, offset } = best;
    const known = out.find((o) => o.wallId === wall.id && Math.abs(o.offset - offset) < o.width / 2 + 0.3);
    if (known) Object.assign(known, { kind: known.kind === 'opening' && m.kind === 'door' ? 'opening' : m.kind, confidence: 1, include: true });
    else out.push({ id: newId(), wallId: wall.id, kind: m.kind, offset: round2(offset), ...DEFAULT_DIMS[m.kind], confidence: 0.8, include: true });
  }
  return out;
}

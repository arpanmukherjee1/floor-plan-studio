import { OPEN_CEILING_ID } from '../catalog/materials';
import { getCatalogItem } from '../catalog/registry';
import { pointInPolygon } from '../geometry/roomFaces';
import { detectRooms } from '../geometry/rooms';
import { createEmptyProject, createFloor, SLAB_THICKNESS } from '../lib/factory';
import { newId } from '../lib/id';
import { useProjectStore } from '../state/projectStore';
import type { Building, Floor, Id, Opening, PlacedItem, Project, Room, Site, StructuralMember, SurfaceMarking, Vec2, Vec3, Wall } from '../types/model';
import { projectExtent } from './extent';
import type { Layout, LayoutWall, Storey } from './layout';

/** Turns a layout into project entities, as a project of its own or added to the one on screen. */

export interface Placement {
  at: Vec2;
  /** Degrees, clockwise on the plan. */
  turnDeg: number;
}

const ORIGIN: Placement = { at: { x: 0, y: 0 }, turnDeg: 0 };

type FloorParts = Pick<Floor, 'height' | 'walls' | 'openings' | 'rooms' | 'items'> & { structure: StructuralMember[]; markings: SurfaceMarking[] };

export interface Placed {
  floors: FloorParts[];
  site: Pick<Site, 'zones' | 'fences'> & { markings: SurfaceMarking[] };
}

const round = (n: number): number => Math.round(n * 1e4) / 1e4;

/** Moves a layout to its place and gives everything an id. `group` ties its markings together. */
export function placeLayout(layout: Layout, group: string, { at, turnDeg }: Placement = ORIGIN): Placed {
  const a = (turnDeg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const move = (p: Vec2): Vec2 => ({ x: round(at.x + p.x * cos - p.y * sin), y: round(at.y + p.x * sin + p.y * cos) });
  const move3 = (p: Vec3): Vec3 => {
    const q = move({ x: p.x, y: p.z });
    return { x: q.x, y: round(p.y), z: q.y };
  };
  const paint = (list: Layout['markings']): SurfaceMarking[] => list.map((m) => ({ ...m, points: m.points.map(move), id: newId(), group }));
  return {
    floors: layout.storeys.map((s) => ({ height: s.height, ...build(s, move), items: s.items.map((i) => placeItem(i, move, a)), structure: s.members.map((m) => placeMember(m, move3, a)), markings: paint(s.markings) })),
    site: {
      zones: layout.zones.map((z) => ({ ...z, boundary: z.boundary.map(move), id: newId() })),
      fences: layout.fences.map((f) => ({ ...f, points: f.points.map(move), id: newId() })),
      markings: paint(layout.markings),
    },
  };
}

function placeMember(m: Storey['members'][number], move3: (p: Vec3) => Vec3, a: number): StructuralMember {
  const upright = m.from.x === m.to.x && m.from.z === m.to.z;
  return { ...m, from: move3(m.from), to: move3(m.to), id: newId(), ...(upright && a ? { rotation: (m.rotation ?? 0) + a } : {}) };
}

function placeItem(i: Storey['items'][number], move: (p: Vec2) => Vec2, a: number): PlacedItem {
  const p = move(i);
  if (import.meta.env.DEV && !getCatalogItem(i.id)) console.warn(`Unknown catalog item ${i.id}`);
  return {
    id: newId(),
    source: { kind: 'catalog', catalogItemId: i.id },
    transform: { position: { x: p.x, y: round(i.z), z: p.y }, rotationY: i.turn + a, scale: { x: 1, y: 1, z: 1 } },
    ...(i.params && { params: i.params }),
    ...(i.materials && { materialOverrides: i.materials }),
  };
}

function build(s: Storey, move: (p: Vec2) => Vec2): { walls: Wall[]; openings: Opening[]; rooms: Room[] } {
  const openings: Opening[] = [];
  const walls = s.walls.map((w: LayoutWall): Wall => {
    const id = newId();
    for (const o of w.openings)
      openings.push({ id: newId(), kind: o.kind, hostWallId: id, offset: round(o.at), width: round(o.width), height: round(o.height), sillHeight: o.sill ?? 0, ...(o.style && { style: o.style }), ...(o.materialId && { materialId: o.materialId }) });
    return { id, start: move(w.start), end: move(w.end), thickness: w.thickness, height: w.height, ...(w.left && { leftMaterialId: w.left }), ...(w.right && { rightMaterialId: w.right }) };
  });
  const rooms = detectRooms(walls).flatMap((d): Room[] => {
    const named = s.rooms.find((r) => pointInPolygon(move(r.at), d.boundary));
    // parapets and half-height partitions enclose ground too, but only what the layout names is a room
    return named ? [{ id: newId(), name: named.name, boundary: d.boundary, floorMaterialId: named.floor, ceilingMaterialId: named.ceiling, areaSqm: d.areaSqm, auto: true }] : [];
  });
  return { walls, openings, rooms };
}

const floorMarkings = (parts: FloorParts[], ids: Id[]): SurfaceMarking[] => parts.flatMap((f, i) => f.markings.map((m) => ({ ...m, floorId: ids[i] })));

/** A project that holds nothing but this layout. */
export function projectFrom(layout: Layout, name: string): Project {
  const p = createEmptyProject(name);
  const placed = placeLayout(layout, name);
  let elevation = 0;
  p.building.floors = placed.floors.map(({ markings: _, ...parts }, i): Floor => {
    const floor = { ...createFloor(i, parts.height), ...parts, elevation: round(elevation) };
    elevation += parts.height + SLAB_THICKNESS;
    return floor;
  });
  const { markings, ...site } = placed.site;
  p.site = { ...p.site, ...layout.site, ...site, markings: [...markings, ...floorMarkings(placed.floors, p.building.floors.map((f) => f.id))] };
  return p;
}

/** Bounds of a layout before it is placed. */
export function layoutExtent(layout: Layout) {
  const { floors, site } = placeLayout(layout, '');
  return projectExtent(floors.map((f) => ({ walls: f.walls, items: f.items, structure: f.structure })), { ...createEmptyProject().site, ...site }, 'all') ?? { minX: -1, minY: -1, maxX: 1, maxY: 1 };
}

/** Free ground to the right of what is there. */
export function freeSpot(layout: Layout, building: Building, site: Site): Vec2 {
  const there = projectExtent(building.floors, site, 'all');
  if (!there) return { x: 0, y: 0 };
  const e = layoutExtent(layout);
  return { x: Math.ceil(there.maxX + 5 - e.minX), y: Math.round((there.minY + there.maxY) / 2 - (e.minY + e.maxY) / 2) };
}

export interface AddOptions extends Partial<Placement> {
  /** Clears the building, its structure, markings, zones and fences first. */
  replace?: boolean;
}

/** Names already in use get a number, so each structure keeps its own group of markings. */
function freeName(name: string, taken: Set<string | undefined>): string {
  if (!taken.has(name)) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/**
 * Writes a layout into the project on screen. Makes several edits: the caller wraps them in one history group.
 * Returns the name its markings are grouped under and where it went.
 */
export function addLayout(layout: Layout, name: string, options: AddOptions = {}): { group: string; at: Vec2 } {
  const store = useProjectStore.getState;
  if (options.replace) clearProject();
  const before = store().doc;
  const empty = before.building.floors.every((f) => !f.walls.length);
  const at = options.at ?? freeSpot(layout, before.building, before.site);
  const group = freeName(name, new Set((before.site.markings ?? []).map((m) => m.group)));
  const placed = placeLayout(layout, group, { at, turnDeg: options.turnDeg ?? 0 });

  const ids = placed.floors.map((_, i) => store().doc.building.floors[i]?.id ?? store().addFloor());
  placed.floors.forEach((parts, i) => {
    const floor = () => store().doc.building.floors[i];
    const occupied = floor().walls.length > 0;
    const topmost = i === placed.floors.length - 1;
    // a storey that is already in use keeps its height; what is added stands on the same floors
    if (!occupied) store().updateFloor(ids[i], { height: parts.height });
    else if (!topmost) for (const w of parts.walls) if (w.height >= parts.height) w.height = floor().height;
    if (!empty) lowerFrames(parts, layout.site.roof, store().doc.site.roof);
    if (!empty && layout.site.facadeMaterialId) dress(parts, layout.site.facadeMaterialId);
    const f = floor();
    store().setWalls(ids[i], [...f.walls, ...parts.walls], [...f.openings, ...parts.openings]);
    for (const { id: _, ...r } of parts.rooms) store().addRoom(ids[i], r);
    for (const { id: _, ...it } of parts.items) store().addItem(ids[i], it);
    if (parts.structure.length) store().setStructure(ids[i], [...(f.structure ?? []), ...parts.structure]);
  });
  for (const { id: _, ...z } of placed.site.zones) store().addZone(z);
  for (const { id: _, ...f } of placed.site.fences) store().addFence(f);
  const markings = [...placed.site.markings, ...floorMarkings(placed.floors, ids)];
  if (markings.length) store().setMarkings([...(store().doc.site.markings ?? []), ...markings]);
  if (empty) store().updateSite(layout.site);
  else if (before.site.roof.kind === 'none' && layout.site.roof && placed.floors.some((f) => f.rooms.some((r) => r.ceilingMaterialId === OPEN_CEILING_ID))) store().updateSite({ roof: layout.site.roof });
  return { group, at };
}

/** The facade finish belongs to the whole project, so a building added to another one carries its own. */
function dress(parts: FloorParts, facade: Id): void {
  for (const w of parts.walls) {
    if (w.rightMaterialId) continue;
    const l = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) || 1;
    const off = w.thickness / 2 + 0.2;
    const right = { x: (w.start.x + w.end.x) / 2 + ((w.end.y - w.start.y) / l) * off, y: (w.start.y + w.end.y) / 2 - ((w.end.x - w.start.x) / l) * off };
    if (!parts.rooms.some((r) => pointInPolygon(right, r.boundary))) w.rightMaterialId = facade;
  }
}

const slope = (r: Site['roof'] | undefined): number => (r && (r.kind === 'gable' || r.kind === 'hip') ? Math.tan((r.pitchDeg * Math.PI) / 180) : 0);

/** A project has one roof shape. Where it is flatter than the one the frames were made for, they come down to stay below it. */
function lowerFrames(parts: FloorParts, own: Site['roof'] | undefined, project: Site['roof']): void {
  if (project.kind === 'none' || !parts.walls.length || slope(project) >= slope(own) - 1e-3) return;
  const share = slope(project) / slope(own);
  const eaves = Math.max(...parts.walls.map((w) => w.height));
  const fit = (p: Vec3): Vec3 => (p.y > eaves ? { ...p, y: round(eaves + (p.y - eaves) * share - (1 - share) * 0.3) } : p);
  parts.structure = parts.structure.map((m) => ({ ...m, from: fit(m.from), to: fit(m.to) }));
}

function clearProject(): void {
  const store = useProjectStore.getState;
  for (const f of store().doc.building.floors.slice(1)) store().removeFloor(f.id);
  const f = store().doc.building.floors[0];
  store().removeRooms(f.id, f.rooms.map((r) => r.id));
  store().setWalls(f.id, [], []);
  store().removeItems(f.id, f.items.map((i) => i.id));
  store().setStructure(f.id, []);
  if (f.services) store().setServices(f.id, undefined);
  const { zones, fences } = store().doc.site;
  store().removeSiteEntities([...zones, ...fences].map((e) => e.id));
  store().setMarkings([]);
}

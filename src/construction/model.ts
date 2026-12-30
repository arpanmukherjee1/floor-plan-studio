import { rulesFor, type CodeRules } from '../services/codes';
import { planServices } from '../services/generate';
import { readHouse, type House, type Storey } from '../services/house';
import { floorOutlines, topFloor, wallTop } from '../site/geometry/buildingOutline';
import { pitchedRoof, type PitchedRoof } from '../site/geometry/roof';
import type { FloorServices, Id, Opening, Project, StructuralMember, Vec2, Vec3, Wall } from '../types/model';
import { withStructure } from './structure';

/** Everything the drawings are made from, worked out once. */
export interface DrawingModel {
  project: Project;
  rules: CodeRules;
  house: House;
  storeys: Storey[];
  services: Map<Id, FloorServices>;
  structure: Map<Id, StructuralMember[]>;
  tags: Map<Id, string>;
  roof: RoofModel;
  /** Set when the drawings show a proposal that isn't in the project. */
  servicesProposed: boolean;
  date: string;
  revision: string;
}

export interface RoofModel {
  kind: 'flat' | 'pitched';
  /** The project shows no roof; a flat one is drawn as an assumption. */
  assumed: boolean;
  /** World height of the wall tops it rests on. */
  base: number;
  /** World height of the highest point. */
  top: number;
  outlines: Vec2[][];
  pitched: PitchedRoof[];
}

export const PARAPET = 0.34;
export const ROOF_DEPTH = 0.3;
export const SLAB = 0.2;

export function drawingModel(source: Project, revision = 'P1'): DrawingModel {
  const rules = rulesFor(source.settings.buildingCode);
  const missing = source.building.floors.every((f) => !f.services?.points.length);
  let project = source;
  if (missing) {
    const plan = planServices(source);
    project = { ...source, building: { ...source.building, floors: source.building.floors.map((f) => ({ ...f, services: plan.get(f.id) })) } };
  }
  const house = readHouse(project);
  const storeys = house.storeys.filter((s) => s.floor.walls.length > 0);
  return {
    project, rules, house, storeys,
    services: new Map(project.building.floors.map((f) => [f.id, f.services ?? { points: [], runs: [], circuits: [] }])),
    structure: withStructure(house, rules),
    tags: tagsOf(storeys),
    roof: roofOf(project),
    servicesProposed: missing,
    date: new Date().toISOString().slice(0, 10),
    revision,
  };
}

/** D1, D2 … and W1, W2 … through all storeys, in reading order. */
function tagsOf(storeys: Storey[]): Map<Id, string> {
  const tags = new Map<Id, string>();
  const count = { D: 0, W: 0, O: 0 };
  for (const { floor } of storeys) {
    const place = (o: Opening) => {
      const w = floor.walls.find((x) => x.id === o.hostWallId)!;
      const t = o.offset / (Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y) || 1);
      return { x: w.start.x + (w.end.x - w.start.x) * t, y: w.start.y + (w.end.y - w.start.y) * t };
    };
    floor.openings.filter((o) => floor.walls.some((w) => w.id === o.hostWallId))
      .map((o) => ({ o, p: place(o) }))
      .sort((a, b) => Math.round(a.p.y * 2) - Math.round(b.p.y * 2) || a.p.x - b.p.x)
      .forEach(({ o }) => {
        const letter = o.kind === 'window' ? 'W' : o.kind === 'door' ? 'D' : 'O';
        tags.set(o.id, `${letter}${++count[letter]}`);
      });
  }
  return tags;
}

function roofOf(project: Project): RoofModel {
  const floor = topFloor(project.building);
  const { kind, pitchDeg, overhang } = project.site.roof;
  if (!floor) return { kind: 'flat', assumed: true, base: 0, top: 0, outlines: [], pitched: [] };
  const base = wallTop(floor);
  const outlines = floorOutlines(floor);
  const pitched = kind === 'gable' || kind === 'hip' ? outlines.map((o) => pitchedRoof(o, kind, pitchDeg, overhang, base)) : [];
  if (pitched.length && pitched.every((r) => r)) {
    const roofs = pitched as PitchedRoof[];
    return { kind: 'pitched', assumed: false, base, top: Math.max(...roofs.flatMap((r) => r.slopes.flatMap((s) => s.points.map((p) => p.y)))), outlines, pitched: roofs };
  }
  return { kind: 'flat', assumed: kind === 'none', base, top: base + PARAPET, outlines, pitched: [] };
}

export const wallOf = (s: Storey, o: Opening): Wall | undefined => s.floor.walls.find((w) => w.id === o.hostWallId);

/** Height of the roof surface over a plan point, or null beyond its edge. */
export function roofHeightAt(roof: RoofModel, p: Vec2): number | null {
  let best: number | null = null;
  for (const r of roof.pitched)
    for (const { points } of r.slopes) {
      const [a, b, c] = points;
      const flat = points.map((q) => ({ x: q.x, y: q.z }));
      if (!inside(p, flat)) continue;
      const n = normal(a, b, c);
      if (Math.abs(n.y) < 1e-6) continue;
      const y = a.y - (n.x * (p.x - a.x) + n.z * (p.y - a.z)) / n.y;
      if (best === null || y > best) best = y;
    }
  return best;
}

function normal(a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z };
  return { x: u.y * v.z - u.z * v.y, y: u.z * v.x - u.x * v.z, z: u.x * v.y - u.y * v.x };
}

function inside(p: Vec2, poly: Vec2[]): boolean {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
}

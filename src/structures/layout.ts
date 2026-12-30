import type { FenceRun, Id, Site, SiteZone, SiteZoneKind, StructuralMember, SurfaceMarking, Vec2 } from '../types/model';
import { ZONE_DEFAULTS } from '../site/constants';

/**
 * What a template or building block produces: plain plan data round its own origin, without ids. `place.ts` moves it
 * to where it is wanted and writes it to the project. No three.js, no stores.
 */

export type NewMember = Omit<StructuralMember, 'id'>;
export type NewMarking = Omit<SurfaceMarking, 'id' | 'floorId' | 'group'>;

export interface LayoutOpening {
  kind: 'door' | 'window' | 'opening';
  /** Centre, metres from the wall's start. */
  at: number;
  width: number;
  height: number;
  sill?: number;
  style?: string;
  materialId?: Id;
}

/** Left is the side at +90 degrees from start to end; going round a rectangle x first, that is the inside. */
export interface LayoutWall {
  start: Vec2;
  end: Vec2;
  thickness: number;
  height: number;
  left?: Id;
  right?: Id;
  openings: LayoutOpening[];
}

/** Name and finishes for whichever room `at` lies in. */
export interface LayoutRoom {
  at: Vec2;
  name: string;
  floor: Id;
  ceiling: Id;
}

export interface LayoutItem {
  id: Id;
  x: number;
  y: number;
  /** Height above the storey's floor. */
  z: number;
  /** Plan rotation, radians. 0 faces +y. */
  turn: number;
  params?: Record<string, number>;
  materials?: Record<string, Id>;
}

export interface Storey {
  height: number;
  walls: LayoutWall[];
  rooms: LayoutRoom[];
  items: LayoutItem[];
  members: NewMember[];
  /** Painted on this storey's floor. */
  markings: NewMarking[];
}

export interface Layout {
  storeys: Storey[];
  /** On the ground outside. */
  markings: NewMarking[];
  zones: Omit<SiteZone, 'id'>[];
  fences: Omit<FenceRun, 'id'>[];
  /** Applied when the layout becomes a project of its own. */
  site: Partial<Pick<Site, 'groundMaterialId' | 'facadeMaterialId' | 'roof'>>;
}

export interface WallLook {
  thickness: number;
  height: number;
  inside?: Id;
  outside?: Id;
}

export type SideName = 'north' | 'east' | 'south' | 'west';

/** Collects a layout. North is -y, the top of the plan. */
export class Sketch {
  readonly storeys: Storey[] = [];
  readonly markings: NewMarking[] = [];
  readonly zones: Layout['zones'] = [];
  readonly fences: Layout['fences'] = [];
  site: Layout['site'] = {};

  storey(height: number): Storey {
    const s: Storey = { height, walls: [], rooms: [], items: [], members: [], markings: [] };
    this.storeys.push(s);
    return s;
  }

  zone(kind: SiteZoneKind, boundary: Vec2[], patch: Partial<SiteZone> = {}): void {
    const { name, height, materialId } = ZONE_DEFAULTS[kind];
    this.zones.push({ kind, name, height, materialId, ...patch, boundary });
  }

  done(): Layout {
    const { storeys, markings, zones, fences, site } = this;
    return { storeys, markings, zones, fences, site };
  }
}

export const at = (x: number, y: number): Vec2 => ({ x, y });

export const rect = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];

export function wall(storey: Storey, start: Vec2, end: Vec2, look: WallLook): LayoutWall {
  const w: LayoutWall = { start, end, thickness: look.thickness, height: look.height, left: look.inside, right: look.outside, openings: [] };
  storey.walls.push(w);
  return w;
}

/** Four walls round a rectangle, by the side they stand on. North runs west to east, east north to south, and so on round. */
export function shell(storey: Storey, x0: number, y0: number, x1: number, y1: number, look: WallLook): Record<SideName, LayoutWall> {
  const [nw, ne, se, sw] = rect(x0, y0, x1, y1);
  return { north: wall(storey, nw, ne, look), east: wall(storey, ne, se, look), south: wall(storey, se, sw, look), west: wall(storey, sw, nw, look) };
}

export const wallSpan = (w: LayoutWall): number => Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);

/** Openings evenly spread: one in the middle of each of `count` equal bays between `from` and `to`. */
export function spread(w: LayoutWall, count: number, opening: Omit<LayoutOpening, 'at'>, from = 0, to = wallSpan(w)): void {
  for (let i = 0; i < count; i++) w.openings.push({ ...opening, at: from + ((i + 0.5) / count) * (to - from) });
}

export function item(storey: Storey, id: Id, x: number, y: number, turnDeg = 0, more: Partial<Omit<LayoutItem, 'id' | 'x' | 'y' | 'turn'>> = {}): void {
  storey.items.push({ id, x, y, z: 0, turn: (turnDeg * Math.PI) / 180, ...more });
}

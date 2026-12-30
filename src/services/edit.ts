import { newId } from '../lib/id';
import { dist } from '../geometry/vec';
import { useProjectStore } from '../state/projectStore';
import { useViewStore } from '../state/viewStore';
import type { FloorServices, Id, ServicePoint, ServiceSystem, Vec2 } from '../types/model';
import { circuitFor, planServices, rerouted } from './generate';
import { planOf } from './generate/pointSet';
import { facing, placeNear, readHouse, type Source, type Storey } from './house';
import { ALL_SYSTEMS, kindOf } from './kinds';

/** Changes to the services made by hand, by the panel, the plan and the assistant alike. Every change draws the runs again. */

const EMPTY: FloorServices = { points: [], runs: [], circuits: [] };
/** How far from a wall something that belongs on one still snaps to it, m. */
const REACH = 1;

const mm = (v: number) => Math.round(v * 1000) / 1000;

/** Place and direction for a kind of point near `at`: on the nearest wall face if it belongs on a wall. */
export function settle(storey: Storey, kind: string, at: Vec2): Pick<ServicePoint, 'rotationY' | 'wallId'> & { at: Vec2 } {
  if (kindOf(kind).wall) {
    const spot = placeNear([...storey.rooms.flatMap((r) => r.faces), ...storey.outside], storey.floor.openings, at, { height: 0, corner: 0, jamb: 0, behindFurniture: true }, REACH);
    if (spot) return { at: spot.at, rotationY: facing(spot.out), wallId: spot.face.wall.id };
  }
  return { at, rotationY: 0, wallId: undefined };
}

function heightFor(storey: Storey, services: FloorServices, kind: string, at: Vec2): number {
  const near = services.points.filter((p) => p.kind === kind).sort((a, b) => dist(planOf(a), at) - dist(planOf(b), at))[0];
  if (near) return near.position.y;
  const h = kindOf(kind).height ?? 0;
  return h === 'ceiling' ? storey.floor.height : h;
}

export type Edit =
  | { do: 'add'; id?: Id; kind: string; at: Vec2; height?: number; label?: string; load?: number }
  | { do: 'move'; id: Id; at: Vec2; height?: number }
  | { do: 'change'; id: Id; to: Partial<Pick<ServicePoint, 'label' | 'load' | 'circuitId' | 'rotationY'>> & { height?: number } }
  | { do: 'delete'; id: Id };

/** All edits, then the runs once. Unknown ids are left alone; `added` lists the new points in order. */
export function applyEdits(src: Source, floorId: Id, edits: Edit[]): { services: FloorServices; added: Id[] } {
  const house = readHouse(src);
  const storey = house.storeys.find((s) => s.floor.id === floorId);
  const before = src.building.floors.find((f) => f.id === floorId)?.services ?? EMPTY;
  const added: Id[] = [];
  if (!storey) return { services: before, added };
  let services = before;
  for (const e of edits) {
    let { points } = services;
    if (e.do === 'add') {
      const { at, ...fixed } = settle(storey, e.kind, e.at);
      const info = kindOf(e.kind);
      const p: ServicePoint = {
        id: e.id ?? newId(), system: info.system, kind: e.kind, ...fixed,
        position: { x: mm(at.x), y: mm(e.height ?? heightFor(storey, services, e.kind, at)), z: mm(at.y) },
        ...((e.load ?? info.load) !== undefined && { load: e.load ?? info.load }), ...(e.label && { label: e.label }),
      };
      const circuitId = circuitFor(services, p);
      points = [...points, circuitId ? { ...p, circuitId } : p];
      added.push(p.id);
    } else if (e.do === 'delete') points = points.filter((p) => p.id !== e.id);
    else
      points = points.map((p) => {
        if (p.id !== e.id) return p;
        // `auto` goes: generating again must keep what was set by hand
        const { auto: _auto, ...own } = p;
        if (e.do === 'change') {
          const { height, ...to } = e.to;
          return { ...own, ...to, position: { ...p.position, y: height ?? p.position.y } };
        }
        const { at, ...fixed } = settle(storey, p.kind, e.at);
        return { ...own, ...fixed, position: { x: mm(at.x), y: e.height ?? p.position.y, z: mm(at.y) } };
      });
    services = { ...services, points };
  }
  return { services: rerouted(src, floorId, services, house), added };
}

/** The same in the open project, as one undo step. */
export function editServices(floorId: Id, edits: Edit[]): Id[] {
  const store = useProjectStore.getState();
  const { services, added } = applyEdits(store.toProject(), floorId, edits);
  store.setServices(floorId, services);
  return added;
}

/** Plans the whole building, or some systems of it, as one undo step, and shows the result. */
export function generateServices(systems?: ServiceSystem[]): void {
  const store = useProjectStore.getState();
  const plan = planServices(store.toProject(), { systems });
  store.beginHistoryGroup();
  for (const [floorId, services] of plan) store.setServices(floorId, services);
  store.endHistoryGroup();
  const view = useViewStore.getState();
  view.setVisibleSystems(ALL_SYSTEMS.filter((s) => view.visibleSystems.includes(s) || !systems || systems.includes(s)));
}

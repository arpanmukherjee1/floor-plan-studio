import type { FloorServices, Id, ServicePoint, ServiceRun, ServiceSystem } from '../../types/model';
import { dist } from '../../geometry/vec';
import { rulesFor } from '../codes';
import { readHouse, type House, type Source, type Storey } from '../house';
import { ALL_SYSTEMS, kindOf } from '../kinds';
import { assignCircuits, isLamp } from './circuits';
import { data, fire, lighting, power } from './electric';
import { mergeKept, planOf, PointSet } from './pointSet';
import { buildRuns } from './runs';
import { drainage, fixtures, gas, heating, rainwater, ventilation, water } from './wet';

export interface PlanOptions {
  /** Work these out anew and leave the others as they are. */
  systems?: ServiceSystem[];
}

/**
 * Proposes wiring, water, drainage, air and heat for the whole building. The same project always gives the same answer.
 * Storeys are planned together, because stacks, risers and the main board serve all of them. Points placed or moved by hand
 * (no `auto`) stay where they are.
 */
export function planServices(src: Source, options: PlanOptions = {}): Map<Id, FloorServices> {
  const rules = rulesFor(src.settings.buildingCode);
  const systems = new Set(options.systems ?? ALL_SYSTEMS);
  const house = readHouse(src);
  const old = (s: Storey): FloorServices => s.floor.services ?? { points: [], runs: [], circuits: [] };
  const sets = house.storeys.map((s) => new PointSet(s, old(s).points.filter((p) => !p.auto)));
  const ground = sets.find((s) => s.storey === house.ground);

  // the order matters: what comes first gets the better place on the wall
  sets.forEach((s) => fixtures(s, rules));
  drainage(house, sets, rules);
  sets.forEach((s) => power(house, s, rules));
  water(house, sets, rules);
  sets.forEach((s) => lighting(house, s, rules));
  sets.forEach((s) => fire(s, rules));
  sets.forEach((s) => ventilation(s, rules));
  heating(house, sets, rules);
  sets.forEach((s) => data(house, s, rules));
  sets.forEach((s) => gas(s, rules));
  if (ground) rainwater(house, ground, rules);

  const planned = new Map<Id, FloorServices>();
  sets.forEach((set) => {
    const before = old(set.storey);
    const kept = before.points.filter((p) => !p.auto);
    const fresh = mergeKept(set.points.filter((p) => systems.has(p.system)), kept);
    const others = before.points.filter((p) => p.auto && !systems.has(p.system));
    const points = [...fresh, ...others].map((p) => ({ ...p }));
    planned.set(set.storey.floor.id, { points, runs: [], circuits: assignCircuits(set.storey, points, rules) });
  });
  for (const s of house.storeys) {
    const plan = planned.get(s.floor.id)!;
    plan.runs = buildRuns(house, s, planned, rules, old(s).runs.filter((r) => !r.auto));
  }
  return planned;
}

/** Runs of one storey again, after a point was moved, added or deleted. */
export function rerouted(src: Source, floorId: Id, services: FloorServices, house: House = readHouse(src)): FloorServices {
  const storey = house.storeys.find((s) => s.floor.id === floorId);
  if (!storey) return services;
  const all = new Map(house.storeys.map((s) => [s.floor.id, s === storey ? services : (s.floor.services ?? { points: [], runs: [], circuits: [] })]));
  const kept: ServiceRun[] = services.runs.filter((r) => !r.auto);
  return { ...services, runs: buildRuns(house, storey, all, rulesFor(src.settings.buildingCode), kept) };
}

/** The circuit a new point joins: the one its nearest like-minded neighbour is on. */
export function circuitFor(services: FloorServices, p: ServicePoint): Id | undefined {
  const alike = (q: ServicePoint) =>
    q.circuitId && (q.kind === p.kind || (isLamp(q) && isLamp(p)) || (p.kind.startsWith('switch') && isLamp(q)) || (p.kind.startsWith('socket') && q.kind.startsWith('socket') && p.kind !== 'socketCee' && q.kind !== 'socketCee'));
  const near = services.points.filter(alike).sort((a, b) => dist(planOf(a), planOf(p)) - dist(planOf(b), planOf(p)))[0];
  if (near) return near.circuitId;
  if (!['power', 'lighting', 'fire'].includes(kindOf(p.kind).system)) return undefined;
  return services.circuits.find((c) => c.system === kindOf(p.kind).system)?.id;
}

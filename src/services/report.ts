import type { FloorServices, Id, ServiceCircuit, ServicePoint, ServiceSystem } from '../types/model';
import { dist } from '../geometry/vec';
import { cableName, maxBreaker, rulesFor, type CodeRules } from './codes';
import { isRing, roomOf, wattsOf } from './generate/circuits';
import { switchedRoom } from './generate/electric';
import { planOf } from './generate/pointSet';
import { runLength } from './generate/runs';
import { FIXTURES } from './generate/wet';
import { readHouse, type House, type Source } from './house';
import { kindOf } from './kinds';

/** Sums and checks over the services of a building: circuits with their loads, pipe lengths, and what looks wrong. */

export interface CircuitLine {
  circuit: ServiceCircuit;
  floorId: Id;
  points: ServicePoint[];
  watts: number;
  /** Design current: the connected load, or for sockets what they may draw at once. */
  amps: number;
  cableLength: number;
  ring: boolean;
}

export interface Warning {
  level: 'error' | 'warning' | 'info';
  text: string;
  floorId?: Id;
  pointId?: Id;
  circuitId?: Id;
}

const NONE: FloorServices = { points: [], runs: [], circuits: [] };

/** 240 V between two legs for the big loads in the US, three-phase for industrial sockets. */
export function voltsOf(circuit: ServiceCircuit, rules: CodeRules): number {
  if (/\.c\.(cee|roofFan)/.test(circuit.id)) return rules.id === 'us' ? 360 : 690;
  if (rules.id === 'us' && /\.c\.(cooker|heater|heatSource|ev|ac)/.test(circuit.id)) return 240;
  return rules.volts;
}

export function circuitLines(src: Source): CircuitLine[] {
  const rules = rulesFor(src.settings.buildingCode);
  return src.building.floors.flatMap((f) => {
    const s = f.services ?? NONE;
    return s.circuits.map((circuit): CircuitLine => {
      const points = s.points.filter((p) => p.circuitId === circuit.id);
      const watts = points.reduce((sum, p) => sum + wattsOf(p), 0);
      const sockets = points.length > 0 && points.every((p) => ['socket2', 'socket1', 'socketWP'].includes(p.kind));
      // nobody uses every socket at once: the largest appliance in full, the rest at a fifth
      const largest = Math.max(0, ...points.map(wattsOf), sockets ? 2000 : 0);
      const demand = sockets ? largest + Math.max(0, watts - largest) * 0.2 : watts;
      return {
        circuit, floorId: f.id, points, watts,
        amps: Math.round((demand / voltsOf(circuit, rules)) * 10) / 10,
        cableLength: s.runs.filter((r) => r.circuitId === circuit.id).reduce((sum, r) => sum + runLength(r), 0),
        ring: isRing(circuit, rules),
      };
    });
  });
}

/** Share of each kind of load that counts towards the supply. */
const DIVERSITY: [RegExp, number][] = [[/\.c\.lights/, 0.66], [/\.c\.(sockets|kitchen)/, 0.4], [/\.c\.(cooker|cee)/, 0.4], [/\.c\.alarms/, 1], [/\.c\.fixed/, 0.6]];

export interface Demand {
  connected: number; // W
  maximum: number; // W, after diversity
  amps: number; // per phase
  phases: 1 | 3;
}

export function demandOf(lines: CircuitLine[], rules: CodeRules): Demand {
  const connected = lines.reduce((s, l) => s + l.watts, 0);
  const maximum = lines.reduce((s, l) => {
    const share = DIVERSITY.find(([re]) => re.test(l.circuit.id))?.[1] ?? 1;
    return s + l.watts * share;
  }, 0);
  const volts = rules.id === 'us' ? 240 : rules.volts;
  const phases = maximum / volts > rules.mainSwitch * 0.8 || lines.some((l) => /\.c\.cee/.test(l.circuit.id)) ? 3 : 1;
  return { connected, maximum, amps: Math.round(maximum / volts / phases), phases };
}

export interface RunTotal {
  system: ServiceSystem;
  size: number;
  length: number;
}

/** Metres of cable, pipe and duct per system and size, ten percent added for waste. */
export function runTotals(floors: { services?: FloorServices }[]): RunTotal[] {
  const totals = new Map<string, RunTotal>();
  for (const f of floors)
    for (const r of f.services?.runs ?? []) {
      const key = `${r.system}|${r.size}`;
      const t = totals.get(key) ?? { system: r.system, size: r.size, length: 0 };
      t.length += runLength(r) * 1.1;
      totals.set(key, t);
    }
  return [...totals.values()].sort((a, b) => a.system.localeCompare(b.system) || a.size - b.size);
}

/** Lowest pipe level at a chamber, stack foot or outfall, relative to its storey. */
export function invertAt(services: FloorServices, pointId: Id): number | undefined {
  const ys = services.runs.filter((r) => r.slope).flatMap((r) => [...(r.fromId === pointId ? [r.path[0].y] : []), ...(r.toId === pointId ? [r.path.at(-1)!.y] : [])]);
  return ys.length ? Math.min(...ys) : undefined;
}

export function checkServices(src: Source, house: House = readHouse(src)): Warning[] {
  const rules = rulesFor(src.settings.buildingCode);
  const out: Warning[] = [];
  const warn = (text: string, more: Partial<Warning> = {}) => out.push({ level: 'warning', text, ...more });
  const floors = src.building.floors;
  const all = floors.flatMap((f) => f.services?.points ?? []);
  if (!house.ground) return [{ level: 'info', text: 'No storey has closed walls yet. Draw the rooms first, then generate.' }];
  if (!all.length) return [{ level: 'info', text: 'Nothing planned yet. Press Generate.' }];

  const devices = house.storeys.flatMap((s) => s.devices);
  if (!devices.some((d) => d.kind in FIXTURES))
    warn('No kitchen or bathroom fittings on the plan, so there is no water or drainage. Place a sink, a WC or a shower and generate again.');
  else {
    if (!devices.some((d) => d.kind === 'wc')) warn('There is no WC in the building.');
    if (!devices.some((d) => d.kind === 'sink')) warn('There is no kitchen sink in the building.');
  }
  if (!all.some((p) => p.kind === 'consumerUnit')) out.push({ level: 'error', text: 'There is no consumer unit, so nothing electrical can be connected.' });

  if (floors.some((f) => f.services?.circuits.some((c) => !rules.cables.some((x) => Math.abs(x.mm2 - c.cable) < 0.01)))) warn('This was planned under the rules of another country. Plan everything again.');
  for (const l of circuitLines(src)) {
    const { circuit: c } = l;
    const at = { floorId: l.floorId, circuitId: c.id };
    if (!l.points.length) out.push({ level: 'info', text: `Circuit “${c.name}” has no points.`, ...at });
    if (l.amps > c.breaker) out.push({ level: 'error', text: `Circuit “${c.name}” is overloaded: ${l.amps} A on a ${c.breaker} A breaker.`, ...at });
    const limit = maxBreaker(rules, c.cable, l.ring);
    if (c.breaker > limit) out.push({ level: 'error', text: `Circuit “${c.name}”: a ${c.breaker} A breaker does not protect ${cableName(rules, c.cable)} cable (at most ${limit} A).`, ...at });
    if (!c.rcd) warn(`Circuit “${c.name}” has no residual-current protection.`, at);
    // voltage drop at the far end, half the length as a measure for spread-out loads
    const drop = (2 * 0.0225 * l.cableLength * 0.5 * Math.min(l.amps, c.breaker)) / c.cable / (l.ring ? 4 : 1);
    if (drop > voltsOf(c, rules) * 0.05) warn(`Circuit “${c.name}” is long: check its voltage drop or use a thicker cable.`, at);
  }

  for (const s of house.storeys) {
    const services = s.floor.services ?? NONE;
    const at = { floorId: s.floor.id };
    for (const p of services.points) {
      const { system, name, wall } = kindOf(p.kind);
      const here = { ...at, pointId: p.id };
      if ((system === 'power' || system === 'lighting') && !p.circuitId && !['consumerUnit', 'supplyIntake', 'earthRod'].includes(p.kind)) warn(`${name} is on no circuit.`, here);
      if (p.wallId && !s.floor.walls.some((w) => w.id === p.wallId)) warn(`${name}: the wall it was fixed to is gone. Move it or generate again.`, here);
      if (p.itemId && !s.floor.items.some((i) => i.id === p.itemId)) warn(`${name}${p.label ? ` (${p.label})` : ''}: what it served is gone. Delete it or generate again.`, here);
      const room = wall ? roomOf(s, p) : undefined;
      if (['socket2', 'socket1'].includes(p.kind) && room && rules.sockets.bathroom === 'none')
        for (const d of room.devices) if ((d.kind === 'bath' || d.kind === 'shower') && dist(planOf(p), d.at) < 2.5 + d.d / 2) warn(`A socket is too close to the ${d.name.toLowerCase()}.`, here);
    }
    // fittings placed after the last run
    const served = new Set(services.points.map((p) => p.itemId));
    const missing = s.devices.filter((d) => (d.kind in FIXTURES || (d.kind === 'lamp' && d.mount !== 'floor')) && !served.has(d.id));
    if (missing.length && services.points.length) warn(`${missing.length} fitting${missing.length > 1 ? 's' : ''} on ${s.floor.name} (${[...new Set(missing.map((d) => d.name))].slice(0, 3).join(', ')}) came after the last generation. Generate again to connect ${missing.length > 1 ? 'them' : 'it'}.`, at);
    for (const room of s.rooms) {
      const inside = services.points.filter((p) => roomOf(s, p) === room);
      const lit = services.points.some((p) => p.system === 'lighting' && !p.kind.startsWith('switch') && roomOf(s, p) === room);
      if (services.points.some((p) => p.system === 'lighting') && !lit) warn(`${room.name} has no light.`, at);
      if (lit && !services.points.some((p) => p.kind.startsWith('switch') && switchedRoom(s, p) === room)) warn(`${room.name} has no light switch.`, at);
      if (room.wet && services.points.some((p) => p.system === 'ventilation') && !inside.some((p) => p.kind === 'extractFan')) warn(`${room.name} has no extract fan.`, at);
    }
    for (const g of services.points.filter((p) => p.kind === 'waste')) {
      const outlets = services.points.filter((p) => p.kind === 'soilStack' || p.kind === 'gully');
      const d = Math.min(...outlets.map((o) => dist(planOf(o), planOf(g))));
      if (d > rules.waste.reach + 1.5) warn(`The waste of ${g.label ?? 'a fitting'} is ${d.toFixed(1)} m from its stack. It needs its own vent or a nearer stack.`, { ...at, pointId: g.id });
    }
  }
  const ground = house.ground.floor.services;
  if (all.some((p) => p.kind === 'downpipe') && !all.some((p) => p.kind === 'soakaway')) warn(`The plot has no free place ${rules.rain.soakawayDistance} m from the house for a soakaway. Rainwater is taken to the street instead: ask the water company.`);
  if (all.some((p) => p.kind === 'sewer')) {
    const sewer = all.find((p) => p.kind === 'sewer')!;
    const y = ground && invertAt(ground, sewer.id);
    out.push({ level: 'info', text: `The position${y !== undefined ? ` and depth (${Math.abs(y).toFixed(2)} m)` : ''} of the public sewer are assumed. Find out the real ones before digging.` });
  }
  if (!house.plotKnown) out.push({ level: 'info', text: 'The plot boundary is assumed 5 m around the building. Draw a fence or garden to set it.' });
  return out;
}

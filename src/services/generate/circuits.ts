import { dist } from '../../geometry/vec';
import { pointInPolygon } from '../../geometry/roomFaces';
import { add, scale } from '../../geometry/vec';
import type { ServiceCircuit, ServicePoint, ServiceSystem } from '../../types/model';
import type { CircuitRule, CodeRules } from '../codes';
import type { RoomInfo, Storey } from '../house';
import { LAMP_KINDS } from '../kinds';
import { switchedRoom } from './electric';
import { planOf } from './pointSet';

/** Electrical load a point puts on its circuit, W. */
export function wattsOf(p: ServicePoint): number {
  // a heat pump draws about a third of its output; bigger plant burns fuel and only needs power for pumps
  if (p.kind === 'heatSource') return (p.load ?? 0) > 12000 ? 500 : Math.max(1000, Math.round((p.load ?? 0) / 3));
  if (p.kind === 'extractFan' || p.kind === 'cookerHood') return 40;
  if (p.kind === 'roofFan') return 550;
  if (p.kind === 'unitHeater') return 300;
  if (p.kind === 'smokeAlarm' || p.kind === 'heatAlarm') return 5;
  return p.system === 'power' || p.system === 'lighting' ? (p.load ?? 0) : 0;
}

const SHARED = ['lamp', 'downlight', 'linearLamp', 'wallLamp', 'outdoorLamp', 'emergencyLight', 'ceilingFan', 'highBay', 'mastLight'];

/** The room a wall or ceiling point serves. */
export function roomOf(storey: Storey, p: ServicePoint): RoomInfo | undefined {
  const at = planOf(p);
  const front = add(at, scale({ x: -Math.sin(p.rotationY), y: Math.cos(p.rotationY) }, 0.12));
  return storey.rooms.find((r) => pointInPolygon(front, r.boundary)) ?? storey.rooms.find((r) => pointInPolygon(at, r.boundary));
}

/** Nearest neighbour order, so neighbouring rooms share a circuit and cables are short. */
function inOrder(points: ServicePoint[], from: { x: number; y: number }): ServicePoint[] {
  const left = [...points];
  const out: ServicePoint[] = [];
  let at = from;
  while (left.length) {
    let best = 0;
    left.forEach((p, i) => dist(planOf(p), at) < dist(planOf(left[best]), at) - 1e-6 && (best = i));
    const [p] = left.splice(best, 1);
    out.push(p);
    at = planOf(p);
  }
  return out;
}

/**
 * Splits the points of one storey over circuits and writes each point's circuitId. Appliances with a high load get their own;
 * lights and sockets are filled up to the limits of the code, room after room.
 */
export function assignCircuits(storey: Storey, points: ServicePoint[], rules: CodeRules): ServiceCircuit[] {
  const circuits: ServiceCircuit[] = [];
  const start = points.find((p) => p.kind === 'consumerUnit') ? planOf(points.find((p) => p.kind === 'consumerUnit')!) : (storey.rooms[0]?.centre ?? { x: 0, y: 0 });
  const make = (key: string, name: string, system: ServiceSystem, rule: CircuitRule): ServiceCircuit => {
    const c = { id: `${storey.floor.id}.c.${key}`, name, system, breaker: rule.breaker, cable: rule.cable, rcd: true };
    circuits.push(c);
    return c;
  };
  for (const p of points) delete p.circuitId;
  const level = storey.level ? ` ${storey.floor.name}` : '';

  // lights: whole rooms at a time
  const lights = points.filter((p) => SHARED.includes(p.kind));
  const groups = new Map<string, ServicePoint[]>();
  for (const p of inOrder(lights, start)) {
    const key = p.kind === 'outdoorLamp' || p.kind === 'mastLight' ? 'outside' : p.kind === 'emergencyLight' ? 'emergency' : (roomOf(storey, p)?.id ?? 'outside');
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const L = rules.circuits.lights;
  const rest: ServicePoint[][] = [];
  let current: ServicePoint[] = [];
  for (const list of groups.values()) {
    for (const p of list) {
      const load = [...current, p].reduce((s, x) => s + wattsOf(x), 0);
      if (current.length && (current.length >= L.maxPoints || load > L.maxLoad)) rest.push((current = []));
      if (!rest.length) rest.push(current);
      current.push(p);
    }
  }
  rest.forEach((list, i) => {
    const heavy = list.some((p) => wattsOf(p) >= 1000);
    const c = make(`lights${i + 1}`, `Lights${level}${rest.length > 1 ? ` ${i + 1}` : ''}`, 'lighting', heavy ? rules.circuits.fixed : L);
    list.forEach((p) => (p.circuitId = c.id));
  });
  // a switch belongs to the circuit of the lamps it works
  for (const s of points.filter((p) => p.kind.startsWith('switch'))) {
    const room = switchedRoom(storey, s);
    const lamps = lights.filter((p) => p.circuitId);
    const own = lamps.filter((p) => room && pointInPolygon(planOf(p), room.boundary));
    const near = (own.length ? own : lamps).sort((a, b) => dist(planOf(a), planOf(s)) - dist(planOf(b), planOf(s)))[0];
    if (near) s.circuitId = near.circuitId;
  }

  // sockets
  const isKitchen = (p: ServicePoint) => p.label === 'Worktop' || roomOf(storey, p)?.use === 'kitchen' || (!!p.itemId && !!roomOf(storey, p)?.hasKitchen);
  const sockets = points.filter((p) => ['socket2', 'socket1', 'socketWP'].includes(p.kind));
  const fill = (list: ServicePoint[], key: string, name: string, rule: CircuitRule & { maxPoints: number; maxArea?: number }) => {
    const byArea = rule.maxArea ? Math.ceil(storey.area / rule.maxArea) : 1;
    const n = Math.max(Math.ceil(list.length / rule.maxPoints), list.length ? Math.min(byArea, Math.ceil(list.length / 4)) : 0);
    const size = Math.ceil(list.length / n);
    for (let i = 0; i < n; i++) {
      const c = make(`${key}${i + 1}`, `${name}${level}${n > 1 ? ` ${i + 1}` : ''}`, 'power', rule);
      inOrder(list, start).slice(i * size, (i + 1) * size).forEach((p) => (p.circuitId = c.id));
    }
  };
  fill(sockets.filter((p) => !isKitchen(p)), 'sockets', 'Sockets', rules.circuits.sockets);
  fill(sockets.filter(isKitchen), 'kitchen', 'Kitchen sockets', rules.circuits.kitchen);

  // one circuit each
  const alone: [string[], keyof CodeRules['circuits'], string][] = [
    [['cookerOutlet'], 'cooker', 'Cooker'],
    [['heaterOutlet'], 'waterHeater', 'Water heater'],
    [['heatSource'], 'heating', 'Heat pump / boiler'],
    [['acOutlet'], 'aircon', 'Air conditioner'],
    [['evCharger'], 'ev', 'Vehicle charger'],
    [['doorMotor'], 'fixed', 'Door motor'],
    [['roofFan'], 'fixed', 'Roof fan'],
  ];
  for (const [kinds, rule, name] of alone) {
    const list = points.filter((p) => kinds.includes(p.kind));
    list.forEach((p, i) => {
      const r = rules.circuits[rule];
      const own = p.kind === 'cookerOutlet' && (p.load ?? 0) <= 3000 ? rules.circuits.fixed : r;
      const c = make(`${kinds[0]}${i + 1}`, `${kinds[0] === 'cookerOutlet' && p.label ? p.label : name}${level}${list.length > 1 && kinds[0] !== 'cookerOutlet' ? ` ${i + 1}` : ''}`, 'power', own);
      p.circuitId = c.id;
    });
  }
  const pairs = points.filter((p) => p.kind === 'socketCee');
  for (let i = 0; i < pairs.length; i += 2) {
    const c = make(`cee${i / 2 + 1}`, `Three-phase sockets${level} ${i / 2 + 1}`, 'power', rules.circuits.industrial);
    inOrder(pairs, start).slice(i, i + 2).forEach((p) => (p.circuitId = c.id));
  }
  const small = points.filter((p) => ['spur', 'extractFan', 'cookerHood', 'unitHeater'].includes(p.kind));
  if (small.length) {
    const c = make('fixed', `Fans and fixed equipment${level}`, 'power', rules.circuits.fixed);
    small.forEach((p) => (p.circuitId = c.id));
  }
  const alarms = points.filter((p) => ['smokeAlarm', 'heatAlarm', 'callPoint'].includes(p.kind));
  if (alarms.length) {
    const c = make('alarms', `Fire alarms${level}`, 'fire', rules.circuits.alarms);
    alarms.forEach((p) => (p.circuitId = c.id));
  }
  return circuits;
}

export const isLamp = (p: ServicePoint): boolean => LAMP_KINDS.includes(p.kind);
/** The ring layout is used for sockets where the code allows it. */
export const isRing = (c: ServiceCircuit, rules: CodeRules): boolean =>
  (/\.c\.sockets\d+$/.test(c.id) && rules.circuits.sockets.layout === 'ring') || (/\.c\.kitchen\d+$/.test(c.id) && rules.circuits.kitchen.layout === 'ring');

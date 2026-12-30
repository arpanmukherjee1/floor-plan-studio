import type { AssistantTool, ToolContext } from '../assistant/types';
import { useProjectStore } from '../state/projectStore';
import type { BuildingCode, Floor, Id, ServicePoint, ServiceSystem } from '../types/model';
import { rulesFor } from './codes';
import { editServices, generateServices, type Edit } from './edit';
import { ALL_SYSTEMS, isKind, KINDS } from './kinds';
import { checkServices, circuitLines, demandOf, runTotals } from './report';

/** What Claude can do with wiring, pipes and air: plan, change, look. */

const MAX_EDITS = 60;
const MAX_POINTS = 150;

function floorOf(id: unknown, context: ToolContext): Floor {
  const floors = useProjectStore.getState().doc.building.floors;
  if (id !== undefined && typeof id !== 'string') throw new Error('storey must be the id or the name of a storey.');
  const floor = id === undefined ? floors.find((f) => f.id === context.floorId) : floors.find((f) => f.id === id || f.name.toLowerCase() === id.toLowerCase());
  if (!floor) throw new Error(`There is no such storey. Storeys: ${floors.map((f) => `${f.name} (${f.id})`).join(', ')}.`);
  return floor;
}

function systemsOf(value: unknown): ServiceSystem[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || !value.length || value.some((s) => !ALL_SYSTEMS.includes(s as ServiceSystem))) throw new Error(`systems must be a list of: ${ALL_SYSTEMS.join(', ')}.`);
  return value as ServiceSystem[];
}

function number(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 10000) throw new Error(`${name} must be a number.`);
  return value;
}
const optional = <T>(value: unknown, read: (v: unknown) => T): T | undefined => (value === undefined ? undefined : read(value));

const point = (p: ServicePoint) => ({
  id: p.id, kind: p.kind, x: p.position.x, y: p.position.z, height: p.position.y,
  ...(p.label && { label: p.label }), ...(p.load !== undefined && { load: p.load }), ...(p.circuitId && { circuit: p.circuitId }), ...(!p.auto && { byHand: true }),
});

function summary() {
  const project = useProjectStore.getState().toProject();
  const { floors } = project.building;
  const rules = rulesFor(project.settings.buildingCode);
  const demand = demandOf(circuitLines(project), rules);
  const points: Record<string, number> = {};
  for (const p of floors.flatMap((f) => f.services?.points ?? [])) points[p.kind] = (points[p.kind] ?? 0) + 1;
  return {
    code: rules.name, points, circuits: floors.reduce((n, f) => n + (f.services?.circuits.length ?? 0), 0), maximumDemandKw: Math.round(demand.maximum / 100) / 10,
    warnings: checkServices(project).filter((w) => w.level !== 'info').slice(0, 12).map((w) => w.text),
  };
}

const planTool: AssistantTool = {
  name: 'plan_services',
  description:
    'Plans the building services by rules for the chosen building code: consumer unit, sockets, switches, lights, circuits, data, smoke alarms, cold and hot water, waste, soil stacks, drains, rainwater, ventilation, heating, gas. ' +
    'Works on all storeys together, because stacks, risers and the board serve all of them. Points placed or moved by hand are kept; everything else in the chosen systems is replaced. ' +
    'Use it once rooms, doors and fittings (sink, WC, shower, cooker, lamps) are placed, and again after they change. Returns the number of points of each kind, circuits, demand and warnings. The result is a draft for a qualified person to check.',
  inputSchema: {
    type: 'object',
    properties: {
      systems: { type: 'array', items: { enum: ALL_SYSTEMS }, description: 'Only these systems. Leave out for all.' },
      code: { enum: ['eu', 'in', 'us'], description: 'Switch the project to these rules first: eu = IEC/EN with UK practice, in = Indian NBC/IS, us = NEC/IPC.' },
    },
    additionalProperties: false,
  },
  run: (input) => {
    const systems = systemsOf(input.systems);
    const store = useProjectStore.getState();
    if (input.code !== undefined) {
      if (!['eu', 'in', 'us'].includes(input.code as string)) throw new Error('code must be eu, in or us.');
      store.setBuildingCode(input.code as BuildingCode);
    }
    if (!store.doc.building.floors.some((f) => f.walls.length > 2)) throw new Error('There are no rooms yet. Draw closed walls first.');
    generateServices(systems);
    return summary();
  },
};

const editTool: AssistantTool = {
  name: 'edit_services',
  description:
    `Adds, moves, changes or deletes single points of the building services on one storey, then routes cables and pipes again. Up to ${MAX_EDITS} edits in one call. ` +
    'Points that belong on a wall (sockets, switches, radiators) snap to the wall nearest to x, y. New points join the circuit of the nearest similar point. Ids come from services_report. Returns the changed points. ' +
    `Kinds: ${KINDS.map((k) => k.id).join(', ')}.`,
  inputSchema: {
    type: 'object',
    properties: {
      storey: { type: 'string', description: 'Id or name; the storey on screen if left out.' },
      edits: {
        type: 'array', minItems: 1, maxItems: MAX_EDITS,
        items: {
          type: 'object',
          properties: {
            do: { enum: ['add', 'move', 'change', 'delete'] },
            id: { type: 'string', description: 'Point to move, change or delete.' },
            kind: { type: 'string', description: 'For add.' },
            x: { type: 'number' }, y: { type: 'number', description: 'Plan position, m.' },
            height: { type: 'number', description: 'Above the floor, m. Usual height if left out.' },
            label: { type: 'string' },
            load: { type: 'number', description: 'W for electricity and heat, l/s for fans.' },
            circuit: { type: 'string', description: 'Id of the circuit to connect to (change).' },
          },
          required: ['do'],
        },
      },
    },
    required: ['edits'],
    additionalProperties: false,
  },
  run: (input, context) => {
    const floor = floorOf(input.storey, context);
    if (!Array.isArray(input.edits) || !input.edits.length || input.edits.length > MAX_EDITS) throw new Error(`edits must be a list of 1 to ${MAX_EDITS} changes.`);
    const points = floor.services?.points ?? [];
    const edits = input.edits.map((raw: unknown, i): Edit => {
      const e = (raw ?? {}) as Record<string, unknown>;
      const where = `edits[${i}]`;
      const at = () => ({ x: number(e.x, `${where}.x`), y: number(e.y, `${where}.y`) });
      const height = optional(e.height, (v) => number(v, `${where}.height`));
      const load = optional(e.load, (v) => Math.max(0, number(v, `${where}.load`)));
      const label = optional(e.label, (v) => String(v).slice(0, 60));
      if (e.do === 'add') {
        if (typeof e.kind !== 'string' || !isKind(e.kind)) throw new Error(`${where}: "${String(e.kind)}" is not a kind of point. See the list in the description.`);
        return { do: 'add', kind: e.kind, at: at(), height, load, label };
      }
      const id = points.find((p) => p.id === e.id)?.id;
      if (!id) throw new Error(`${where}: there is no point "${String(e.id)}" on ${floor.name}. Call services_report for the ids.`);
      if (e.do === 'delete') return { do: 'delete', id };
      if (e.do === 'move') return { do: 'move', id, at: at(), height };
      if (e.do !== 'change') throw new Error(`${where}.do must be add, move, change or delete.`);
      if (e.circuit !== undefined && !floor.services?.circuits.some((c) => c.id === e.circuit)) throw new Error(`${where}: there is no circuit "${String(e.circuit)}" on ${floor.name}.`);
      return { do: 'change', id, to: { ...(height !== undefined && { height }), ...(load !== undefined && { load }), ...(label !== undefined && { label }), ...(e.circuit !== undefined && { circuitId: e.circuit as Id }) } };
    });
    const added = editServices(floor.id, edits);
    const touched = new Set([...added, ...edits.flatMap((e) => (e.do === 'move' || e.do === 'change' ? [e.id] : []))]);
    const now = useProjectStore.getState().doc.building.floors.find((f) => f.id === floor.id)?.services?.points ?? [];
    return { storey: floor.name, points: now.filter((p) => touched.has(p.id)).map(point), deleted: edits.filter((e) => e.do === 'delete').length };
  },
};

const reportTool: AssistantTool = {
  name: 'services_report',
  description:
    'Reads the building services without changing them: circuits with load, breaker and cable, maximum demand, pipe and cable lengths, warnings, and the points of one storey with their ids and plan positions. ' +
    'Use it before edit_services, or to answer questions about wiring, water, drainage, ventilation and heating.',
  inputSchema: {
    type: 'object',
    properties: {
      storey: { type: 'string', description: 'Id or name; the storey on screen if left out.' },
      systems: { type: 'array', items: { enum: ALL_SYSTEMS }, description: 'List only points of these systems.' },
    },
    additionalProperties: false,
  },
  readOnly: true,
  run: (input, context) => {
    const floor = floorOf(input.storey, context);
    const systems = systemsOf(input.systems) ?? ALL_SYSTEMS;
    const project = useProjectStore.getState().toProject();
    const lines = circuitLines(project);
    const list = (floor.services?.points ?? []).filter((p) => systems.includes(p.system));
    return {
      ...summary(),
      circuitList: lines.map((l) => ({ id: l.circuit.id, name: l.circuit.name, points: l.points.length, watts: Math.round(l.watts), amps: l.amps, breaker: l.circuit.breaker, cableMm2: l.circuit.cable })),
      lengths: runTotals(project.building.floors).map((t) => ({ system: t.system, size: t.size, metres: Math.ceil(t.length) })),
      storey: floor.name,
      pointList: list.slice(0, MAX_POINTS).map(point),
      ...(list.length > MAX_POINTS && { more: `${list.length - MAX_POINTS} more points; ask for fewer systems.` }),
    };
  },
};

export const servicesTools: AssistantTool[] = [planTool, editTool, reportTool];

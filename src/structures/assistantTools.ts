import type { AssistantTool } from '../assistant/types';
import { useProjectStore } from '../state/projectStore';
import type { Floor, Id, MemberKind, StructuralMember, SurfaceMarking, Vec2 } from '../types/model';
import { findMaterial } from '../catalog/materials';
import { newId } from '../lib/id';
import { addStand } from './blocks/stands';
import { badmintonLines, basketballLines, footballLines, handballLines, hockeyLines, tennisLines, trackLines, volleyballLines } from './blocks/markings';
import { changeMarkings, changeMembers, moveMarking, moveMember } from './edit';
import { projectExtent } from './extent';
import { memberName } from './labels';
import { Sketch, type NewMarking, type NewMember } from './layout';
import { addLayout } from './place';
import { buildTemplate, completeParams, findTemplate, TEMPLATES, type Template } from './templates';

const KINDS: MemberKind[] = ['column', 'beam', 'truss', 'purlin', 'brace', 'footing', 'stripFooting', 'step'];

const COURTS: Record<string, () => NewMarking[]> = {
  football: () => footballLines(), basketball: () => basketballLines(), tennis: tennisLines, volleyball: volleyballLines, badminton: badmintonLines, handball: handballLines, hockey: hockeyLines, track400: () => trackLines(8),
};

const doc = () => useProjectStore.getState().doc;
const r2 = (n: number): number => Math.round(n * 100) / 100;

function describeField(f: Template['fields'][number]): string {
  if (f.type === 'choice') return `${f.key}: ${f.options.map((o) => o.value).join('|')} (${f.default})`;
  if (f.type === 'toggle') return `${f.key}: true|false (${f.default})`;
  return `${f.key}: ${f.min}-${f.max}${f.type === 'length' ? ' m' : ''} (${f.default})`;
}

function floorFor(id: unknown, current: Id): Floor {
  const { floors } = doc().building;
  const f = floors.find((x) => x.id === (id ?? current)) ?? (id == null ? floors[0] : undefined);
  if (!f) throw new Error(`There is no storey "${String(id)}". Storeys: ${floors.map((x) => `${x.id} (${x.name})`).join(', ')}.`);
  return f;
}

function num(v: unknown, name: string, min: number, max: number, fallback?: number): number {
  if (v == null && fallback !== undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`"${name}" must be a number.`);
  if (v < min || v > max) throw new Error(`"${name}" must be between ${min} and ${max}, not ${v}.`);
  return v;
}

function pairs(v: unknown, name: string, size: number, min = 1): number[][] {
  if (!Array.isArray(v) || v.length < min || !v.every((p) => Array.isArray(p) && p.length === size && p.every((n) => typeof n === 'number' && Math.abs(n) < 5000)))
    throw new Error(`"${name}" must be a list of at least ${min} [${size === 2 ? 'x, y' : 'x1, y1, x2, y2'}].`);
  return v as number[][];
}

function material(v: unknown, fallback: Id): Id {
  if (v == null) return fallback;
  if (typeof v !== 'string' || findMaterial(doc().materials, v)?.id !== v) throw new Error(`There is no material "${String(v)}". For structure use mat.steel.grey, mat.steel.galvanised, mat.steel.white, mat.concrete.cast or mat.wood.oakveneer.`);
  return v;
}

function color(v: unknown, fallback: string): string {
  if (v == null) return fallback;
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('"color" must look like #ffcc00.');
  return v.toLowerCase();
}

type Op = Record<string, unknown>;

function section(op: Op, w: number, d: number, shape: StructuralMember['section']['shape']): StructuralMember['section'] {
  if (op.shape != null && !['I', 'rect', 'round', 'truss'].includes(op.shape as string)) throw new Error('"shape" must be I, rect, round or truss.');
  return { shape: (op.shape as StructuralMember['section']['shape']) ?? shape, w: num(op.width, 'width', 0.02, 20, w), d: num(op.depth, 'depth', 0.02, 6, d) };
}

/** What `ids`, `kind` or `group` point at. */
function chosen(op: Op, floor: Floor): { members: StructuralMember[]; markings: SurfaceMarking[] } {
  const ids = Array.isArray(op.ids) ? new Set(op.ids as string[]) : undefined;
  if (!ids && op.kind == null && op.group == null) throw new Error(`"${String(op.op)}" needs ids, kind or group, so it is clear what it is about.`);
  const members = (floor.structure ?? []).filter((m) => (ids ? ids.has(m.id) : op.group == null) && (op.kind == null || m.kind === op.kind));
  const markings = (doc().site.markings ?? []).filter((m) => (ids ? ids.has(m.id) : op.kind == null) && (op.group == null || m.group === op.group));
  if (!members.length && !markings.length) throw new Error('Nothing matches. Call list_structures to see what there is.');
  return { members, markings };
}

function run(op: Op, floor: Floor): string {
  const store = useProjectStore.getState();
  const add = (list: NewMember[]) => {
    const now = doc().building.floors.find((f) => f.id === floor.id)?.structure ?? [];
    store.setStructure(floor.id, [...now, ...list.map((m) => ({ ...m, id: newId(), auto: false }))]);
  };
  switch (op.op) {
    case 'add_columns': {
      const spots = pairs(op.at, 'at', 2);
      const height = num(op.height, 'height', 0.2, 60, floor.height);
      const s = section(op, 0.3, 0.3, 'I');
      add(spots.map(([x, y]): NewMember => ({ kind: 'column', from: { x, y: 0, z: y }, to: { x, y: height, z: y }, section: s, materialId: material(op.material, s.shape === 'rect' ? 'mat.concrete.cast' : 'mat.steel.grey') })));
      return `${spots.length} columns`;
    }
    case 'add_beams': {
      const kind = (op.kind ?? 'beam') as MemberKind;
      if (!KINDS.includes(kind)) throw new Error(`"kind" must be one of ${KINDS.join(', ')}.`);
      const lines = pairs(op.lines, 'lines', 4);
      const z = num(op.z, 'z', -10, 60, floor.height - 0.2);
      const z2 = num(op.z2, 'z2', -10, 60, z);
      const s = kind === 'truss' ? section(op, 0.12, 1, 'truss') : section(op, kind === 'purlin' ? 0.08 : 0.2, kind === 'purlin' ? 0.2 : 0.4, 'I');
      add(lines.map(([x1, y1, x2, y2]): NewMember => ({ kind, from: { x: x1, y: z, z: y1 }, to: { x: x2, y: z2, z: y2 }, section: s, materialId: material(op.material, 'mat.steel.grey') })));
      return `${lines.length} ${kind}s`;
    }
    case 'add_stand': {
      const [[x1, y1, x2, y2]] = pairs(op.lines, 'lines', 4);
      const length = Math.hypot(x2 - x1, y2 - y1);
      if (length < 3) throw new Error('A stand must be at least 3 m long.');
      const s = new Sketch().storey(floor.height);
      addStand(s, { from: { x: x1, y: y1 }, to: { x: x2, y: y2 }, rows: Math.round(num(op.rows, 'rows', 1, 60, 6)), seats: op.seats !== false, roof: op.roof === true });
      add(s.members);
      for (const i of s.items)
        store.addItem(floor.id, { source: { kind: 'catalog', catalogItemId: i.id }, transform: { position: { x: i.x, y: i.z, z: i.y }, rotationY: i.turn, scale: { x: 1, y: 1, z: 1 } }, ...(i.params && { params: i.params }) });
      return 'a stand';
    }
    case 'add_marking': {
      const outdoors = floor.id === doc().building.floors[0].id && !floor.rooms.length;
      const on = op.outside === true || outdoors ? {} : { floorId: floor.id };
      let list: NewMarking[];
      if (op.court != null) {
        const make = COURTS[op.court as string];
        if (!make) throw new Error(`"court" must be one of ${Object.keys(COURTS).join(', ')}.`);
        const a = (num(op.turn, 'turn', -360, 360, 0) * Math.PI) / 180;
        const [[cx, cy]] = pairs(op.at, 'at', 2);
        const move = (p: Vec2): Vec2 => ({ x: cx + p.x * Math.cos(a) - p.y * Math.sin(a), y: cy + p.x * Math.sin(a) + p.y * Math.cos(a) });
        list = make().map((m) => ({ ...m, points: m.points.map(move), color: color(op.color, m.color) }));
      } else {
        const points = pairs(op.points, 'points', 2, 2).map(([x, y]) => ({ x, y }));
        const filled = op.filled === true && points.length > 2;
        list = [{ name: String(op.name ?? 'Line'), points, closed: filled || op.closed === true, filled, width: num(op.width, 'width', 0.02, 3, 0.1), color: color(op.color, '#f4f4f0'), ...(op.dash != null && { dash: num(op.dash, 'dash', 0.05, 20) }) }];
      }
      const group = String(op.group ?? op.court ?? op.name ?? 'Markings');
      store.setMarkings([...(doc().site.markings ?? []), ...list.map((m) => ({ ...m, ...on, id: newId(), group }))]);
      return `markings "${group}"`;
    }
    case 'change': {
      const { members, markings } = chosen(op, floor);
      const [dx, dy] = [num(op.dx, 'dx', -2000, 2000, 0), num(op.dy, 'dy', -2000, 2000, 0)];
      changeMembers(floor.id, members.map((m) => m.id), (m) => {
        const moved = moveMember(m, dx, dy);
        if (op.height != null && m.kind === 'column') moved.to = { ...moved.to, y: num(op.height, 'height', 0.2, 60) };
        return { ...moved, section: section(op, m.section.w, m.section.d, m.section.shape), materialId: material(op.material, m.materialId) };
      });
      changeMarkings(markings.map((m) => m.id), (m) => ({ ...moveMarking(m, dx, dy), color: color(op.color, m.color), width: num(op.width, 'width', 0.02, 3, m.width) }));
      return `${members.length + markings.length} changed`;
    }
    case 'delete': {
      const { members, markings } = chosen(op, floor);
      store.deleteEntities(floor.id, [...members.map((m) => ({ type: 'member' as const, id: m.id })), ...markings.map((m) => ({ type: 'marking' as const, id: m.id }))]);
      return `${members.length + markings.length} deleted`;
    }
    default:
      throw new Error('"op" must be add_columns, add_beams, add_stand, add_marking, change or delete.');
  }
}

const listStructures: AssistantTool = {
  name: 'list_structures',
  description:
    'Lists the ready-made structures create_structure can build, with their parameters, and what structure (columns, beams, trusses, stands) and painted markings the project has now. Without "kind" members are counted per kind; with "kind" or "group" each is listed with its id and position, at most 60.',
  readOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      floorId: { type: 'string', description: 'Storey to look at. Default: the one being edited.' },
      kind: { enum: KINDS },
      group: { type: 'string', description: 'Name of a group of markings.' },
    },
    additionalProperties: false,
  },
  run(input, { floorId }) {
    const floor = floorFor(input.floorId, floorId);
    const markings = doc().site.markings ?? [];
    if (input.kind != null || input.group != null) {
      const found = chosen({ op: 'list', kind: input.kind, group: input.group }, floor);
      return {
        members: found.members.slice(0, 60).map((m) => ({ id: m.id, name: memberName(m), from: [r2(m.from.x), r2(m.from.z), r2(m.from.y)], to: [r2(m.to.x), r2(m.to.z), r2(m.to.y)], section: m.section, material: m.materialId })),
        markings: found.markings.slice(0, 60).map((m) => ({ id: m.id, name: m.name, points: m.points.length, start: [r2(m.points[0].x), r2(m.points[0].y)], width: m.width, color: m.color })),
        total: found.members.length + found.markings.length,
      };
    }
    const tally = (keys: string[]) => keys.reduce<Record<string, number>>((n, k) => ({ ...n, [k]: (n[k] ?? 0) + 1 }), {});
    const e = projectExtent(doc().building.floors, doc().site, 'all');
    return {
      templates: Object.fromEntries(TEMPLATES.map((t) => [t.id, t.fields.map(describeField).join('; ')])),
      occupied: e && { x: [r2(e.minX), r2(e.maxX)], y: [r2(e.minY), r2(e.maxY)] },
      members: tally((floor.structure ?? []).map((m) => m.kind)),
      markings: tally(markings.map((m) => m.group ?? m.name)),
    };
  },
};

const createStructure: AssistantTool = {
  name: 'create_structure',
  description:
    'Builds a complete ready-made structure with correct dimensions: walls, frame, roof, floors, equipment, markings, parking. Use it for any whole building or sports ground instead of placing parts one by one, then adjust with other tools. ' +
    'Missing parameters get sensible defaults and sizes are brought into range; call list_structures for the parameters. Without x and y it goes on free ground beside what is there. ' +
    'replace: true clears the building, structure, zones and fences first; only use it when the user wants to start over. Returns where it went and the parameters used.',
  inputSchema: {
    type: 'object',
    properties: {
      template: { enum: TEMPLATES.map((t) => t.id) },
      parameters: { type: 'object', description: 'For example {"length": 60, "width": 40, "height": 10} for a warehouse.' },
      x: { type: 'number', description: 'Plan position of its middle, m' },
      y: { type: 'number' },
      turn: { type: 'number', description: 'Degrees clockwise' },
      replace: { type: 'boolean' },
    },
    required: ['template'],
    additionalProperties: false,
  },
  run(input) {
    const t = findTemplate(String(input.template));
    if (!t) throw new Error(`There is no template "${String(input.template)}". Use one of ${TEMPLATES.map((x) => x.id).join(', ')}.`);
    const given = (input.parameters ?? {}) as Record<string, unknown>;
    const unknown = Object.keys(given).filter((k) => !t.fields.some((f) => f.key === k));
    if (unknown.length) throw new Error(`${t.name} has no parameter ${unknown.join(', ')}. It has ${t.fields.map(describeField).join('; ')}.`);
    if ((input.x == null) !== (input.y == null)) throw new Error('Give both x and y, or neither.');
    const parameters = completeParams(t, given);
    const at = input.x == null ? undefined : { x: num(input.x, 'x', -5000, 5000), y: num(input.y, 'y', -5000, 5000) };
    const layout = buildTemplate(t, parameters);
    const placed = addLayout(layout, t.name, { at, turnDeg: num(input.turn, 'turn', -360, 360, 0), replace: input.replace === true });
    return { created: t.name, at: placed.at, markingsGroup: placed.group, parameters, storeys: layout.storeys.length };
  },
};

const editStructure: AssistantTool = {
  name: 'edit_structure',
  description:
    'Adds, changes and deletes columns, beams, trusses, spectator stands and painted markings on one storey; several operations per call. ' +
    'add_columns: at, height, width/depth/shape. add_beams: lines, kind, z (height of its middle; z2 for the other end). add_stand: lines with the front edge, looking from the pitch the rows climb to its left when going from the first point to the second; rows, seats, roof. ' +
    'add_marking: a whole court (court, at, turn) or points with width, color, closed, filled, dash. change and delete: ids, or everything of a kind or a marking group; dx, dy move it. Get ids from list_structures.',
  inputSchema: {
    type: 'object',
    properties: {
      floorId: { type: 'string', description: 'Default: the storey being edited' },
      operations: {
        type: 'array',
        minItems: 1,
        maxItems: 40,
        items: {
          type: 'object',
          properties: {
            op: { enum: ['add_columns', 'add_beams', 'add_stand', 'add_marking', 'change', 'delete'] },
            at: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: '[[x, y], …]' },
            lines: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: '[[x1, y1, x2, y2], …]' },
            points: { type: 'array', items: { type: 'array', items: { type: 'number' } }, description: '[[x, y], …]' },
            kind: { enum: KINDS },
            ids: { type: 'array', items: { type: 'string' } },
            group: { type: 'string' },
            court: { enum: Object.keys(COURTS) },
            name: { type: 'string' },
            height: { type: 'number' },
            z: { type: 'number' },
            z2: { type: 'number' },
            shape: { enum: ['I', 'rect', 'round', 'truss'] },
            width: { type: 'number', description: 'Section or line width, m' },
            depth: { type: 'number' },
            material: { type: 'string', description: 'Material id' },
            color: { type: 'string', description: '#rrggbb' },
            dash: { type: 'number' },
            closed: { type: 'boolean' },
            filled: { type: 'boolean' },
            outside: { type: 'boolean', description: 'Marking on the ground instead of the floor' },
            rows: { type: 'number' },
            seats: { type: 'boolean' },
            roof: { type: 'boolean' },
            turn: { type: 'number' },
            dx: { type: 'number' },
            dy: { type: 'number' },
          },
          required: ['op'],
          additionalProperties: false,
        },
      },
    },
    required: ['operations'],
    additionalProperties: false,
  },
  run(input, { floorId }) {
    const floor = floorFor(input.floorId, floorId);
    if (!Array.isArray(input.operations) || !input.operations.length) throw new Error('"operations" must be a list with at least one operation.');
    const done: string[] = [];
    for (const [i, op] of (input.operations as Op[]).entries()) {
      try {
        // the storey as the operations before this one left it
        done.push(run(op, floorFor(floor.id, floorId)));
      } catch (e) {
        throw new Error(`Operation ${i + 1}: ${(e as Error).message}${done.length ? ` The ${done.length} before it were done.` : ''}`);
      }
    }
    return { done };
  },
};

export const structuresTools: AssistantTool[] = [listStructures, createStructure, editStructure];

import { describe, expect, it } from 'vitest';
import { createSampleProject } from '../sample/sampleProject';
import { createShowHome } from '../sample/showHome';
import { createEmptyProject } from '../lib/factory';
import { projectSchema } from '../validation/projectSchema';
import { closestPointOnSegment, dist } from '../geometry/vec';
import type { Floor, Project, ServicePoint, ServiceRun } from '../types/model';
import { CODES, maxBreaker } from './codes';
import { circuitFor, planServices, rerouted } from './generate';
import { planOf } from './generate/pointSet';
import { isKind } from './kinds';
import { checkServices, circuitLines, invertAt } from './report';

const withServices = (p: Project): Project => {
  const plan = planServices(p);
  return { ...p, building: { ...p.building, floors: p.building.floors.map((f) => ({ ...f, services: plan.get(f.id) })) } };
};
const all = (p: Project): ServicePoint[] => p.building.floors.flatMap((f) => f.services?.points ?? []);
const of = (p: Project, kind: string) => all(p).filter((x) => x.kind === kind);

/** Two storeys with a bathroom each, one above the other but not at the same spot. */
function twoStoreys(): Project {
  const p = createShowHome();
  const ground = p.building.floors[0];
  const map = new Map(ground.walls.map((w) => [w.id, `${w.id}-up`]));
  const upper: Floor = {
    ...structuredClone(ground), id: 'upper', name: 'Level 2', index: 1, elevation: 2.9,
    walls: ground.walls.map((w) => ({ ...w, id: map.get(w.id)! })),
    rooms: ground.rooms.map((r) => ({ ...r, id: `${r.id}-up` })),
    openings: ground.openings.map((o) => ({ ...o, id: `${o.id}-up`, hostWallId: map.get(o.hostWallId)! })),
    items: ground.items.filter((i) => i.transform.position.z > 0 && i.transform.position.z < 8).map((i) => ({ ...i, id: `${i.id}-up` })),
  };
  return { ...p, building: { ...p.building, floors: [ground, upper] } };
}

function warehouse(): Project {
  const p = createEmptyProject('Warehouse');
  const wall = (id: string, x1: number, y1: number, x2: number, y2: number) => ({ id, start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.2, height: 8 });
  const f = p.building.floors[0];
  f.height = 8;
  f.walls = [wall('n', 0, 0, 60, 0), wall('e', 60, 0, 60, 30), wall('s', 60, 30, 0, 30), wall('w', 0, 30, 0, 0)];
  f.openings = [
    { id: 'gate', kind: 'door', hostWallId: 's', offset: 15, width: 4, height: 4.5, sillHeight: 0 },
    { id: 'door', kind: 'door', hostWallId: 's', offset: 40, width: 1, height: 2.1, sillHeight: 0 },
  ];
  return p;
}

describe('show home', () => {
  it('comes with its wiring and drains planned', () => {
    const p = createShowHome();
    const { points, runs, circuits } = p.building.floors[0].services!;
    for (const system of ['power', 'lighting', 'drainage'] as const) {
      expect(points.some((x) => x.system === system)).toBe(true);
      expect(runs.some((r) => r.system === system)).toBe(true);
    }
    expect(circuits.length).toBeGreaterThan(3);
    expect(checkServices(p).filter((w) => w.level === 'error')).toEqual([]);
  });
});

const cases: [string, () => Project][] = [['flat', createSampleProject], ['house', createShowHome], ['two storeys', twoStoreys], ['warehouse', warehouse]];

describe.each(cases)('planServices: %s', (_, make) => {
  const base = make();
  const p = withServices(base);

  it('is valid, repeatable and complete', () => {
    expect(() => projectSchema.parse(p)).not.toThrow();
    expect(planServices(base)).toEqual(planServices(base));
    expect(all(p).every((x) => isKind(x.kind) && x.auto)).toBe(true);
    const ids = p.building.floors.flatMap((f) => [...f.services!.points, ...f.services!.runs, ...f.services!.circuits]).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(of(p, 'consumerUnit')).toHaveLength(1);
  });

  it('puts wall points on their wall and clear of doors and windows', () => {
    for (const f of p.building.floors)
      for (const x of f.services!.points) {
        const w = f.walls.find((v) => v.id === x.wallId);
        if (!w) continue;
        const at = planOf(x);
        expect(dist(closestPointOnSegment(at, w.start, w.end).point, at)).toBeLessThan(w.thickness / 2 + 0.02);
        if (!/^(socket|switch|consumerUnit)/.test(x.kind)) continue;
        for (const o of f.openings.filter((v) => v.hostWallId === w.id)) {
          const along = dist(at, w.start) ** 2 - (w.thickness / 2) ** 2;
          const gap = Math.abs(Math.sqrt(Math.max(0, along)) - o.offset) - o.width / 2;
          const over = x.position.y > o.sillHeight && x.position.y < o.sillHeight + o.height;
          if (over) expect(gap, `${x.kind} at ${at.x},${at.y}`).toBeGreaterThan(0.03);
        }
      }
  });

  it('runs square to the building, with drains falling', () => {
    for (const f of p.building.floors)
      for (const r of f.services!.runs) {
        const buried = r.path.some((q) => q.y < -0.4);
        r.path.slice(1).forEach((b, i) => {
          const a = r.path[i];
          const moves = [a.x - b.x, a.z - b.z].filter((d) => Math.abs(d) > 0.02).length;
          if (!buried && r.system !== 'ventilation' && r.label !== 'Meter tails') expect(moves, `${r.system} ${r.label ?? ''} ${JSON.stringify(r.path)}`).toBeLessThan(2);
          if (r.slope) expect(b.y).toBeLessThanOrEqual(a.y + 1e-6);
        });
      }
  });

  it('gives every electrical point a circuit within its limits', () => {
    const lines = circuitLines(p);
    for (const l of lines) {
      expect(l.points.length, l.circuit.name).toBeGreaterThan(0);
      expect(l.amps, l.circuit.name).toBeLessThanOrEqual(l.circuit.breaker);
      expect(l.cableLength, l.circuit.name).toBeGreaterThan(0);
    }
    expect(checkServices(p).filter((w) => w.level === 'error')).toEqual([]);
  });
});

describe('planServices', () => {
  it('connects every fitting of the house and lines up the stacks of two storeys', () => {
    const p = withServices(twoStoreys());
    const [g, u] = p.building.floors.map((f) => f.services!);
    for (const s of [g, u]) for (const w of s.points.filter((x) => ['waste', 'wcPan', 'coldTap', 'hotTap'].includes(x.kind))) expect(s.runs.some((r) => r.fromId === w.id || r.toId === w.id), w.kind).toBe(true);
    const at = (s: typeof g) => s.points.filter((x) => x.kind === 'soilStack').map((x) => `${x.position.x},${x.position.z}`);
    expect(at(u).length).toBeGreaterThan(0);
    expect(at(g)).toEqual(expect.arrayContaining(at(u)));
  });

  it('brings all drains to the sewer, lower and lower', () => {
    const p = withServices(createShowHome());
    const s = p.building.floors[0].services!;
    const next = (id: string) => s.runs.find((r: ServiceRun) => r.fromId === id && r.slope && r.system === 'drainage' && r.path[0].y < -0.4);
    const sewer = s.points.find((x) => x.kind === 'sewer')!;
    for (const start of s.points.filter((x) => ['soilStack', 'gully'].includes(x.kind))) {
      let at = start.id;
      let level = 0;
      for (let i = 0; i < 20 && at !== sewer.id; i++) {
        const r = next(at)!;
        expect(r, at).toBeTruthy();
        expect(r.path[0].y).toBeLessThanOrEqual(level + 1e-6);
        level = r.path.at(-1)!.y;
        at = r.toId!;
      }
      expect(at).toBe(sewer.id);
    }
    expect(invertAt(s, sewer.id)).toBeLessThan(-0.6);
  });

  it('puts switches on the handle side, and a bathroom switch outside by UK practice', () => {
    const p = withServices(createShowHome());
    const f = p.building.floors[0];
    const bath = f.services!.points.find((x) => x.kind.startsWith('switch') && x.label === 'Bathroom')!;
    expect(bath.position.x).toBeLessThan(7.6); // on the living-room side of the spine wall
    // bathroom door at 5.1 on the spine with hinges flipped to the wall's end: the handle is towards the start
    expect(bath.position.z).toBeLessThan(5.1);
    const us = withServices({ ...createShowHome(), settings: { ...createShowHome().settings, buildingCode: 'us' } });
    expect(us.building.floors[0].services!.points.find((x) => x.kind.startsWith('switch') && x.label === 'Bathroom')!.position.x).toBeGreaterThan(7.6);
  });

  it('keeps hand-moved points and replaces nothing twice', () => {
    const p = withServices(createShowHome());
    const f = p.building.floors[0];
    const s = f.services!;
    const count = s.points.filter((x) => x.kind === 'socket2').length;
    const moved = { ...s.points.find((x) => x.kind === 'socket2')! };
    delete moved.auto;
    moved.position = { ...moved.position, x: moved.position.x + 0.3 };
    const points = s.points.map((x) => (x.id === moved.id ? moved : x));
    const again = planServices({ ...p, building: { ...p.building, floors: [{ ...f, services: { ...s, points } }] } }).get(f.id)!;
    expect(again.points.find((x) => x.id === moved.id)?.position).toEqual(moved.position);
    expect(again.points.filter((x) => x.kind === 'socket2').length).toBeLessThanOrEqual(count);
    const run = rerouted(p, f.id, { ...s, points }).runs.find((r) => r.toId === moved.id && r.circuitId)!;
    expect(run.path.at(-1)).toEqual(moved.position);
  });

  it('changes only the systems asked for', () => {
    const p = withServices(createShowHome());
    const f = p.building.floors[0];
    const next = planServices(p, { systems: ['lighting'] }).get(f.id)!;
    expect(next.points.filter((x) => x.system === 'drainage')).toEqual(f.services!.points.filter((x) => x.system === 'drainage'));
  });

  it('finds the circuit for a point added by hand', () => {
    const p = withServices(createShowHome());
    const s = p.building.floors[0].services!;
    const like = s.points.find((x) => x.kind === 'socket2')!;
    expect(circuitFor(s, { ...like, id: 'new', circuitId: undefined })).toBe(like.circuitId);
  });

  it('lights a hall with a grid and drains a pitch without a building', () => {
    const p = withServices(warehouse());
    expect(of(p, 'highBay').length).toBeGreaterThan(12);
    expect(of(p, 'callPoint').length).toBe(2);
    const pitch = createEmptyProject('Pitch');
    pitch.site.zones = [{ id: 'z', name: 'Pitch', kind: 'pitch', boundary: [{ x: 0, y: 0 }, { x: 105, y: 0 }, { x: 105, y: 68 }, { x: 0, y: 68 }], materialId: 'mat.ground.grass', height: 0 }];
    const s = withServices(pitch).building.floors[0].services!;
    expect(s.runs.filter((r) => r.label === 'Land drain').length).toBeGreaterThan(10);
  });
});

describe('warnings', () => {
  it('names an overloaded circuit, a wrong breaker and missing fittings', () => {
    const p = withServices(createSampleProject());
    expect(checkServices(p).some((w) => /no water or drainage/.test(w.text))).toBe(true);
    const f = p.building.floors[0];
    const c = f.services!.circuits[0];
    c.breaker = 63;
    f.services!.points.find((x) => x.circuitId === c.id)!.load = 20000;
    const texts = checkServices(p).filter((w) => w.level === 'error').map((w) => w.text);
    expect(texts.some((t) => /overloaded/.test(t))).toBe(true);
    expect(texts.some((t) => /does not protect/.test(t))).toBe(true);
  });
});

it('protects every standard circuit with a cable that fits, in all codes', () => {
  for (const code of Object.values(CODES))
    for (const [name, c] of Object.entries(code.circuits)) {
      const ring = 'layout' in c && c.layout === 'ring';
      expect(c.breaker, `${code.id} ${name}`).toBeLessThanOrEqual(maxBreaker(code, c.cable, ring));
    }
});

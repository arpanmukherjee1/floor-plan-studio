import { add, dist, normalize, rotate, scale, sub } from '../../geometry/vec';
import { boundsOf, mainAngle, clipHalfPlane } from '../../site/geometry/polygon';
import { SLAB_THICKNESS } from '../../lib/factory';
import type { FloorServices, Id, ServiceCircuit, ServicePoint, ServiceRun, ServiceSystem, SiteZone, Vec2, Vec3 } from '../../types/model';
import type { CodeRules } from '../codes';
import type { House, Storey } from '../house';
import { isRing } from './circuits';
import { drainTree } from './drains';
import { planOf } from './pointSet';
import { depths, downstream, pieces, Router, straighten, type Tree } from './router';
import { FIXTURES } from './wet';

/** Cables, pipes and ducts between the points of one storey. Everything here can be worked out again at any time. */

const at3 = (p: Vec2, y: number): Vec3 => ({ x: round(p.x), y: round(y), z: round(p.y) });
const round = (v: number) => Math.round(v * 1000) / 1000;

/** Depths below the floor, so that crossing systems pass each other. */
const LAYER = { cable: -0.05, data: -0.07, gas: -0.08, water: -0.1, heating: -0.14, waste: -0.12 };
/** Distance from the wall face, for the same reason. */
const LANE = { cable: 0.08, data: 0.05, cold: 0.2, hot: 0.26, flow: 0.32, back: 0.38, waste: 0.44, gas: 0.14 };

type Services = Map<Id, Pick<FloorServices, 'points' | 'circuits'>>;

export function buildRuns(house: House, storey: Storey, services: Services, rules: CodeRules, kept: ServiceRun[] = []): ServiceRun[] {
  return new RunBuilder(house, storey, services, rules, kept).build();
}

class RunBuilder {
  private runs: ServiceRun[] = [];
  private count = 0;
  private routers = new Map<number, Router>();
  private points: ServicePoint[];
  private circuits: ServiceCircuit[];
  private top: number;
  private keptIds: Set<Id>;

  constructor(private house: House, private storey: Storey, private services: Services, private rules: CodeRules, private kept: ServiceRun[]) {
    const own = services.get(storey.floor.id);
    this.points = own?.points ?? [];
    this.circuits = own?.circuits ?? [];
    // above the ceiling; on trays below the roof where there is none
    this.top = storey.rooms.some((r) => r.use === 'hall') ? storey.floor.height - 0.12 : storey.floor.height + 0.05;
    this.keptIds = new Set(kept.map((r) => r.id));
  }

  build(): ServiceRun[] {
    this.cables();
    this.dataCables();
    this.waterPipes();
    this.wastePipes();
    this.stacks();
    this.buried('manhole', 'sewer', ['soilStack', 'gully'], 'drainage', this.rules.waste.drain);
    this.rain();
    this.ducts();
    this.heating();
    this.gas();
    return [...this.runs, ...this.kept];
  }

  private add(system: ServiceSystem, path: Vec3[], size: number, more: Partial<ServiceRun> = {}): ServiceRun | undefined {
    const clean = path.filter((p, i) => !i || Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y, p.z - path[i - 1].z) > 0.004);
    if (clean.length < 2) return undefined;
    let id: Id;
    do id = `${this.storey.floor.id}.r.${++this.count}`;
    while (this.keptIds.has(id));
    const run: ServiceRun = { id, system, path: clean, size, ...more, auto: true };
    this.runs.push(run);
    return run;
  }

  private router(lane: number): Router {
    let r = this.routers.get(lane);
    if (!r) this.routers.set(lane, (r = new Router(this.storey, lane)));
    return r;
  }

  private of = (...kinds: string[]) => this.points.filter((p) => kinds.includes(p.kind));

  /** Where a system starts on this storey: its own source, or the riser from the storey that has one. */
  private source(kind: string): { p: ServicePoint; own: boolean; drop: number } | null {
    const here = this.of(kind)[0];
    if (here) return { p: here, own: true, drop: 0 };
    for (const s of this.house.storeys) {
      const p = this.services.get(s.floor.id)?.points.find((x) => x.kind === kind);
      if (p) return { p, own: false, drop: s.floor.elevation - this.storey.floor.elevation };
    }
    return null;
  }

  /** One riser between this storey and the source. */
  private riser(system: ServiceSystem, src: { p: ServicePoint; drop: number }, y: number, size: number, more: Partial<ServiceRun> = {}): void {
    this.add(system, [at3(planOf(src.p), src.drop + src.p.position.y), at3(planOf(src.p), y)], size, { label: 'Riser', ...more });
  }

  /** Tree from the source at one level, with a vertical piece at each end. */
  private spread(
    system: ServiceSystem, source: ServicePoint, own: boolean, targets: ServicePoint[], lane: number, y: number,
    size: (targets: ServicePoint[]) => number, more: Partial<ServiceRun> = {},
  ): Tree | null {
    if (!targets.length) return null;
    const { tree, ends } = this.router(lane).tree(planOf(source), targets.map(planOf));
    const below = tree.nodes.map(() => [] as ServicePoint[]);
    ends.forEach((n, i) => n >= 0 && below[n].push(targets[i]));
    for (let i = tree.nodes.length - 1; i > 0; i--) below[tree.nodes[i].parent].push(...below[i]);
    if (own) this.add(system, [source.position, at3(planOf(source), y)], size(targets), { fromId: source.id, ...more });
    for (const { nodes } of pieces(tree, ends)) {
      const line = straighten(nodes.map((n) => tree.nodes[n].at)).map((p) => at3(p, y));
      this.add(system, line, size(below[nodes[1]]), { ...(nodes[0] === 0 && { fromId: source.id }), ...more });
    }
    targets.forEach((t, i) => {
      if (ends[i] >= 0) this.add(system, [at3(planOf(t), y), t.position], size([t]), { toId: t.id, ...more });
    });
    return tree;
  }

  // --- electricity ---------------------------------------------------------

  private cables(): void {
    const src = this.source('consumerUnit');
    if (!src) return;
    const used = this.circuits.filter((c) => this.points.some((p) => p.circuitId === c.id));
    if (!src.own && used.length) this.riser('power', src, this.top, Math.max(...used.map((c) => c.cable)), { label: `Riser, ${used.length} circuits` });
    used.forEach((c, i) => {
      const list = this.points.filter((p) => p.circuitId === c.id);
      const lane = LANE.cable + (i % 4) * 0.025;
      const high = list.filter((p) => this.isHigh(p));
      const low = list.filter((p) => !this.isHigh(p));
      const more = { circuitId: c.id };
      const nudge = (i % 6) * 0.012;
      this.spread(c.system, src.p, src.own, high, lane, this.top + nudge, () => c.cable, more);
      this.spread(c.system, src.p, src.own, low, lane, LAYER.cable - nudge, () => c.cable, more);
      if (isRing(c, this.rules) && low.length > 2) {
        // back to the board from the socket furthest away: that closes the ring
        const far = low.reduce((a, b) => (dist(planOf(b), planOf(src.p)) > dist(planOf(a), planOf(src.p)) ? b : a));
        const { tree } = this.router(lane + 0.05).tree(planOf(far), [planOf(src.p)]);
        this.add(c.system, straighten(tree.nodes.map((n) => n.at)).map((p) => at3(p, LAYER.cable - nudge - 0.006)), c.cable, { ...more, fromId: far.id, label: 'Ring return' });
      }
    });
    const meter = this.of('supplyIntake')[0];
    if (meter && src.own) {
      this.add('power', [meter.position, { ...src.p.position, y: meter.position.y }, src.p.position], 25, { fromId: meter.id, toId: src.p.id, label: 'Meter tails' });
      const edge = this.toStreet(planOf(meter));
      this.add('power', [at3(edge, -0.6), at3(planOf(meter), -0.6), meter.position], 25, { toId: meter.id, label: 'Supply cable' });
      const rod = this.of('earthRod')[0];
      if (rod) this.add('power', [meter.position, at3(planOf(meter), -0.3), rod.position], 16, { toId: rod.id, label: 'Earthing' });
    }
  }

  private isHigh = (p: ServicePoint) => p.position.y > this.storey.floor.height * 0.6 || p.kind.startsWith('switch') || p.kind === 'callPoint' || p.kind === 'thermostat';

  /** Straight out to the street edge of the plot. */
  private toStreet(p: Vec2): Vec2 {
    const { street, plot } = this.house;
    const edge = Math.max(...plot.map((q) => q.x * street.x + q.y * street.y));
    return add(p, scale(street, Math.max(0.5, edge - (p.x * street.x + p.y * street.y))));
  }

  private dataCables(): void {
    const src = this.source('dataHub');
    const list = this.of('dataSocket', 'tvSocket', 'accessPoint');
    if (!src || !list.length) return;
    if (!src.own) this.riser('data', src, this.top, 6);
    this.spread('data', src.p, src.own, list.filter((p) => !this.isHigh(p)), LANE.data, LAYER.data, () => 6);
    this.spread('data', src.p, src.own, list.filter(this.isHigh), LANE.data, this.top + 0.08, () => 6);
  }

  // --- water ---------------------------------------------------------------

  private waterPipes(): void {
    const { water } = this.rules;
    const size = (list: ServicePoint[]) => {
      const units = list.reduce((s, p) => s + (p.kind === 'waterHeater' ? 6 : (p.load ?? 1)), 0);
      return units <= 4 ? water.branch : units <= 20 ? water.main : units <= 60 ? 32 : 50;
    };
    const cold = this.of('coldTap', 'outsideTap', 'waterHeater');
    const entry = this.source('waterEntry');
    if (entry?.own) {
      const p = planOf(entry.p);
      this.add('coldWater', [at3(this.toStreet(p), -water.cover), at3(p, -water.cover), entry.p.position], water.service, { toId: entry.p.id, label: 'Water service' });
    }
    const tank = this.of('waterTank')[0];
    if (entry && tank) this.riser('coldWater', entry, tank.position.y, water.main, { label: 'Rising main to the tank', toId: tank.id });
    if (entry && cold.length) {
      if (!entry.own && !tank) this.riser('coldWater', entry, LAYER.water, size(cold));
      this.spread('coldWater', entry.p, entry.own, cold, LANE.cold, LAYER.water, size);
    }
    const taps = this.of('hotTap');
    const heaters = this.of('waterHeater');
    if (!taps.length) return;
    if (heaters.length)
      for (const h of heaters) this.spread('hotWater', h, true, taps.filter((t) => nearest(heaters, t) === h), LANE.hot, LAYER.water - 0.02, size);
    else {
      const src = this.source('waterHeater');
      if (!src) return;
      this.riser('hotWater', src, LAYER.water - 0.02, size(taps));
      this.spread('hotWater', src.p, false, taps, LANE.hot, LAYER.water - 0.02, size);
    }
  }

  // --- drains --------------------------------------------------------------

  private wasteSize(p: ServicePoint): number {
    if (p.kind === 'wcPan') return this.rules.waste.wc;
    if (p.kind === 'floorDrain') return this.rules.waste.floorDrain;
    const d = this.storey.devices.find((x) => x.id === p.itemId);
    const f = d && FIXTURES[d.kind];
    return f ? this.rules.waste[f.size] : 40;
  }

  private wastePipes(): void {
    const outlets = this.of('soilStack', 'gully');
    const list = this.of('waste', 'wcPan', 'floorDrain');
    if (!outlets.length) return;
    const fall = this.rules.waste.branchFall;
    for (const out of outlets) {
      const mine = list.filter((p) => nearest(p.kind === 'wcPan' ? outlets.filter((o) => o.kind === 'soilStack') : outlets, p) === out);
      if (!mine.length) continue;
      const { tree, ends } = this.router(LANE.waste).tree(planOf(out), mine.map(planOf));
      const d = depths(tree);
      const base = LAYER.waste - Math.max(...d) * fall;
      const y = (n: number) => base + d[n] * fall;
      const drops = downstream(tree, tree.nodes.map((_, n) => ends.filter((e) => e === n).length));
      const widest: number[] = tree.nodes.map((_, n) => Math.max(0, ...mine.filter((_, i) => ends[i] === n).map((p) => this.wasteSize(p))));
      for (let i = widest.length - 1; i > 0; i--) widest[tree.nodes[i].parent] = Math.max(widest[tree.nodes[i].parent], widest[i]);
      for (const { nodes } of pieces(tree, ends)) {
        const n = nodes[1];
        const size = drops[n] > 1 ? Math.max(50, widest[n]) : widest[n];
        const path = [...nodes].reverse().map((k) => at3(tree.nodes[k].at, y(k)));
        this.add('drainage', path.filter((p, i) => !i || i === path.length - 1 || bend(path[i - 1], p, path[i + 1])), size, { slope: fall, ...(nodes[0] === 0 && { toId: out.id }) });
      }
      mine.forEach((p, i) => ends[i] >= 0 && this.add('drainage', [p.position, at3(planOf(p), y(ends[i]))], this.wasteSize(p), { fromId: p.id }));
      if (out.kind === 'gully') this.add('drainage', [at3(planOf(out), base), at3(planOf(out), -this.rules.waste.cover - 0.1)], this.rules.waste.drain, { fromId: out.id });
    }
  }

  private stacks(): void {
    const last = this.storey === this.house.storeys.filter((s) => s.floor.walls.length > 2).at(-1);
    const { height } = this.storey.floor;
    for (const s of this.of('soilStack')) {
      const foot = this.storey === this.house.ground ? -this.rules.waste.cover - 0.1 : 0;
      this.add('drainage', [at3(planOf(s), last ? height + 1.1 : height + SLAB_THICKNESS), at3(planOf(s), foot)], this.rules.waste.stack, { toId: s.id, label: last ? 'Vent above the roof' : 'Soil stack' });
    }
  }

  /** Chamber to chamber down to the outfall, each one lower than the last. */
  private buried(kind: string, outfall: string, starts: string[], system: ServiceSystem, size: number, cover = this.rules.waste.cover): void {
    const root = this.of(outfall)[0] ?? this.of('sewer')[0];
    const list = this.of(kind);
    if (!root) return;
    const fall = this.rules.waste.drainFall;
    const begin = -cover - 0.1;
    const nodes = [root, ...list];
    const next = drainTree(nodes.map(planOf), this.storey.outlines, this.rules.waste.chamberSpacing);
    const invert = new Map<ServicePoint, number>(list.map((p) => [p, begin]));
    const links: { from: ServicePoint; to: ServicePoint; y: number }[] = [];
    for (const s of this.of(...starts)) {
      const to = list.length ? nearest(list, s)! : root;
      const y = begin - dist(planOf(s), planOf(to)) * fall;
      links.push({ from: s, to, y: begin });
      invert.set(to, Math.min(invert.get(to) ?? begin, y));
    }
    // upstream chambers first: walk down from every one, letting levels sink
    const depth = (i: number): number => (i <= 0 ? 0 : 1 + depth(next[i]));
    const order = nodes.map((_, i) => i).slice(1).sort((a, b) => depth(b) - depth(a));
    for (const i of order) {
      const [a, b] = [nodes[i], nodes[next[i]]];
      if (!b) continue;
      const y = invert.get(a)!;
      links.push({ from: a, to: b, y });
      invert.set(b, Math.min(invert.get(b) ?? 0, y - dist(planOf(a), planOf(b)) * fall));
    }
    for (const { from, to, y } of links) {
      const l = dist(planOf(from), planOf(to));
      this.add(system, [at3(planOf(from), y), at3(planOf(to), y - l * fall)], size, { fromId: from.id, toId: to.id, slope: fall });
    }
  }

  private rain(): void {
    const pipes = this.of('downpipe');
    if (pipes.length) {
      const tops = this.house.storeys.filter((s) => s.floor.walls.length > 2).map((s) => s.floor.elevation + s.floor.height);
      const roof = Math.max(...tops, 0) - this.storey.floor.elevation;
      const size = Number(pipes[0].label?.match(/\d+/)?.[0]) || this.rules.rain.downpipe;
      for (const p of pipes) this.add('rainwater', [at3(planOf(p), roof), at3(planOf(p), -this.rules.waste.cover - 0.1)], size, { toId: p.id });
      this.buried('rainChamber', 'soakaway', ['downpipe'], 'rainwater', pipes.length > 8 ? 160 : this.rules.rain.drain);
    }
    if (this.storey !== (this.house.ground ?? this.house.storeys[0])) return;
    for (const z of this.house.site.zones) if (z.kind === 'pitch' && z.boundary.length > 2) this.pitchDrains(z);
  }

  /** Perforated pipes under a sports ground, 8 m apart, into a collector along its lower end. */
  private pitchDrains(z: SiteZone): void {
    const angle = mainAngle(z.boundary);
    const local = z.boundary.map((p) => rotate(p, -angle));
    const b = boundsOf(local);
    const fall = 0.005;
    const wide = b.maxX - b.minX;
    const n = Math.max(1, Math.round(wide / 8));
    const deep = (b.maxY - b.minY) * fall;
    const back = (x: number, y: number) => rotate({ x, y }, angle);
    for (let i = 0; i < n; i++) {
      const x = b.minX + ((i + 0.5) * wide) / n;
      let line = local;
      for (const side of [(p: Vec2) => p.x - x + 0.01, (p: Vec2) => x + 0.01 - p.x]) line = clipHalfPlane(line, side);
      if (line.length < 2) continue;
      const ys = line.map((p) => p.y);
      const [y0, y1] = [Math.min(...ys), b.maxY + 1];
      this.add('rainwater', [at3(back(x, y0), -0.6), at3(back(x, y1), -0.6 - deep)], 80, { slope: fall, label: 'Land drain' });
    }
    this.add('rainwater', [at3(back(b.minX, b.maxY + 1), -0.65 - deep), at3(back(b.maxX + 1, b.maxY + 1), -0.65 - deep - wide * fall)], 160, { slope: fall, label: 'Collector' });
  }

  // --- air and heat ----------------------------------------------------------

  private ducts(): void {
    const outlets = this.of('outletGrille');
    if (!outlets.length) return;
    for (const fan of this.of('extractFan', 'cookerHood')) {
      const out = nearest(outlets, fan)!;
      const flow = fan.load ?? 15;
      const size = flow <= 15 ? 100 : flow <= 30 ? 125 : flow <= 65 ? 150 : 200;
      const far = dist(planOf(fan), planOf(out));
      const more = { fromId: fan.id, toId: out.id, label: `${flow} l/s` };
      if (far < 0.7) {
        this.add('ventilation', [fan.position, { ...fan.position, y: out.position.y }, out.position], size, more);
        continue;
      }
      const y = Math.min(this.top + 0.12, this.storey.floor.height + 0.17);
      const { tree } = this.router(0.15).tree(planOf(fan), [planOf(out)]);
      this.add('ventilation', [fan.position, ...straighten(tree.nodes.map((n) => n.at)).map((p) => at3(p, y)), out.position], size, more);
    }
  }

  private heating(): void {
    const src = this.source('heatSource');
    const list = this.of('radiator', 'towelRadiator', 'unitHeater');
    if (!src || !list.length) return;
    const size = (l: ServicePoint[]) => {
      const kw = l.reduce((s, p) => s + (p.load ?? 0), 0) / 1000;
      return kw <= 6 ? this.rules.heat.flow : kw <= 14 ? this.rules.water.main : kw <= 25 ? 28 : kw <= 60 ? 42 : 54;
    };
    if (!src.own) this.riser('heating', src, LAYER.heating, size(list), { label: 'Riser, flow and return' });
    const high = list.filter((p) => p.position.y > 1.5);
    const low = list.filter((p) => p.position.y <= 1.5);
    this.spread('heating', src.p, src.own, low, LANE.flow, LAYER.heating, size, { label: 'Flow' });
    this.spread('heating', src.p, false, low, LANE.back, LAYER.heating - 0.02, size, { label: 'Return' });
    this.spread('heating', src.p, src.own, high, LANE.flow, this.top - 0.1, size, { label: 'Flow' });
    this.spread('heating', src.p, false, high, LANE.back, this.top - 0.14, size, { label: 'Return' });
  }

  private gas(): void {
    const meter = this.of('gasMeter')[0];
    if (!meter) return;
    this.add('gas', [at3(this.toStreet(planOf(meter)), -0.6), at3(planOf(meter), -0.6), meter.position], 25, { toId: meter.id, label: 'Gas service' });
    this.spread('gas', meter, true, this.of('gasHob'), LANE.gas, LAYER.gas, () => 22);
  }
}

function nearest(list: ServicePoint[], p: ServicePoint): ServicePoint | undefined {
  return list.reduce<ServicePoint | undefined>((best, x) => (!best || dist(planOf(x), planOf(p)) < dist(planOf(best), planOf(p)) - 1e-6 ? x : best), undefined);
}

const bend = (a: Vec3, p: Vec3, b: Vec3): boolean => {
  const u = normalize(sub({ x: p.x, y: p.z }, { x: a.x, y: a.z }));
  const v = normalize(sub({ x: b.x, y: b.z }, { x: p.x, y: p.z }));
  return Math.abs(u.x * v.y - u.y * v.x) > 1e-4;
};

export const runLength = (r: Pick<ServiceRun, 'path'>): number =>
  r.path.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r.path[i - 1].x, p.y - r.path[i - 1].y, p.z - r.path[i - 1].z) : 0), 0);

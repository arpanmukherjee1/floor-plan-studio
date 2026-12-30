import { findMaterial } from '../catalog/materials';
import { doorStyle } from '../geometry/openings';
import { wallLength } from '../geometry/walls';
import { cableName, pipeName } from '../services/codes';
import { kindOf, systemInfo } from '../services/kinds';
import { runTotals } from '../services/report';
import { finishOf } from '../geometry/wallFinishes';
import { area as polygonArea } from '../site/geometry/polygon';
import type { DrawingModel } from './model';
import { loadBearing, memberLength } from './structure';

/** Bill of materials, measured from the model. Net quantities; waste is only added to pipes and cables. */

export interface Quantity {
  group: string;
  item: string;
  amount: number;
  unit: 'm³' | 'm²' | 'm' | 'no.' | 'kg';
}

export function quantities(model: DrawingModel): Quantity[] {
  const out: Quantity[] = [];
  const add = (group: string, item: string, amount: number, unit: Quantity['unit']) => {
    if (amount > 0.004) out.push({ group, item, amount, unit });
  };
  const { rules } = model;
  const members = model.storeys.flatMap((s) => model.structure.get(s.floor.id) ?? []);
  const volume = (list: typeof members) => list.reduce((t, m) => t + memberLength(m) * m.section.w * m.section.d, 0);

  // earth and concrete
  const strips = members.filter((m) => m.kind === 'stripFooting');
  const pads = members.filter((m) => m.kind === 'footing');
  const dig = strips.reduce((t, m) => t + memberLength(m) * (m.section.w + 0.3) * rules.structure.stripDepth, 0) + pads.reduce((t, m) => t + (m.section.w + 0.6) * (m.section.d + 0.6) * (rules.structure.stripDepth + memberLength(m)), 0);
  add('Groundworks', 'Excavation for foundations', dig, 'm³');
  add('Concrete', `Foundations, ${rules.structure.concrete}`, volume(strips) + volume(pads), 'm³');
  const footprint = model.storeys[0]?.outlines.reduce((t, o) => t + polygonArea(o), 0) ?? 0;
  add('Concrete', 'Ground slab, 150 mm', footprint * 0.15, 'm³');
  add('Concrete', 'Floors above, 200 mm', model.storeys.slice(1).reduce((t, s) => t + s.outlines.reduce((a, o) => a + polygonArea(o), 0), 0) * 0.2, 'm³');
  add('Groundworks', 'Hardcore under the slab, 150 mm', footprint * 0.15, 'm³');
  add('Groundworks', 'Damp-proof membrane', footprint * 1.1, 'm²');

  // walls by thickness
  const walls = new Map<string, number>();
  let outside = 0;
  for (const s of model.storeys) {
    const carrying = loadBearing(s);
    for (const w of s.floor.walls) {
      const holes = s.floor.openings.filter((o) => o.hostWallId === w.id).reduce((t, o) => t + o.width * o.height, 0);
      const net = Math.max(0, wallLength(w) * w.height - holes);
      const outer = s.outside.some((f) => f.wall === w);
      const key = `${outer ? 'Outside wall' : carrying.has(w.id) ? 'Load-bearing inner wall' : 'Partition'}, ${Math.round(w.thickness * 1000)} mm`;
      walls.set(key, (walls.get(key) ?? 0) + net);
      if (outer) outside += net;
    }
  }
  for (const [k, v] of [...walls].sort()) add('Walls', k, v, 'm²');
  add('Walls', 'Outside wall insulation', outside, 'm²');

  const beams = members.filter((m) => !['stripFooting', 'footing'].includes(m.kind));
  const groups = new Map<string, { n: number; l: number }>();
  for (const m of beams) {
    const key = `${m.label ?? m.kind}, ${Math.round(m.section.w * 1000)} x ${Math.round(m.section.d * 1000)}`;
    const g = groups.get(key) ?? { n: 0, l: 0 };
    groups.set(key, { n: g.n + 1, l: g.l + memberLength(m) });
  }
  for (const [k, g] of [...groups].sort()) add('Structure', `${k} (${g.n} no.)`, g.l, 'm');

  // roof
  const slope = model.roof.pitched.reduce((t, r) => t + r.slopes.reduce((a, s) => a + polygonArea(s.points.map((p) => ({ x: p.x, y: p.z }))) / Math.cos(s.pitch), 0), 0);
  const flatRoof = model.roof.kind === 'flat' ? model.roof.outlines.reduce((t, o) => t + polygonArea(o), 0) : 0;
  add('Roof', model.roof.kind === 'pitched' ? 'Roof covering with battens and membrane' : 'Flat roof build-up', slope || flatRoof, 'm²');
  add('Roof', 'Roof insulation', model.roof.outlines.reduce((t, o) => t + polygonArea(o), 0), 'm²');
  add('Roof', 'Gutters', model.roof.pitched.reduce((t, r) => t + r.eaves.reduce((a, [p, q]) => a + Math.hypot(p.x - q.x, p.z - q.z), 0), 0), 'm');

  // openings
  for (const kind of ['door', 'window', 'opening'] as const) {
    const sizes = new Map<string, number>();
    for (const s of model.storeys)
      for (const o of s.floor.openings.filter((x) => x.kind === kind)) {
        const key = `${kind === 'door' ? `Door, ${{ panel: 'panelled', flush: 'flush', glazed: 'glazed', sliding: 'sliding', roller: 'roller shutter', sectional: 'sectional', barn: 'sliding, boarded' }[doorStyle(o)]},` : kind === 'window' ? 'Window,' : 'Lined opening,'} ${Math.round(o.width * 1000)} x ${Math.round(o.height * 1000)}`;
        sizes.set(key, (sizes.get(key) ?? 0) + 1);
      }
    for (const [k, n] of [...sizes].sort()) add('Doors and windows', k, n, 'no.');
  }

  // finishes
  const name = (id: string | undefined, fallback: string) => findMaterial(model.project.materials, id)?.name ?? fallback;
  const finishes = new Map<string, number>();
  const plus = (k: string, v: number) => finishes.set(k, (finishes.get(k) ?? 0) + v);
  for (const s of model.storeys) {
    for (const r of s.rooms) {
      const src = s.floor.rooms.find((x) => x.id === r.id);
      plus(`Floor finish: ${name(src?.floorMaterialId, 'not chosen')}`, r.area);
      plus('Ceiling: plasterboard, skimmed and painted', r.area);
      for (const f of r.faces) {
        const holes = s.floor.openings.filter((o) => o.hostWallId === f.wall.id && o.offset > f.from && o.offset < f.to).reduce((t, o) => t + o.width * o.height, 0);
        plus(`Wall finish: ${name(finishOf(f.wall, f), 'white paint')}`, Math.max(0, (f.to - f.from) * f.wall.height - holes));
      }
    }
  }
  for (const [k, v] of [...finishes].sort()) add('Finishes', k, v, 'm²');

  // services
  const counts = new Map<string, number>();
  for (const s of model.services.values()) for (const p of s.points) counts.set(p.kind, (counts.get(p.kind) ?? 0) + 1);
  for (const [k, n] of [...counts].sort((a, b) => systemInfo(kindOf(a[0]).system).name.localeCompare(systemInfo(kindOf(b[0]).system).name) || a[0].localeCompare(b[0]))) add(systemInfo(kindOf(k).system).name, kindOf(k).name, n, 'no.');
  for (const t of runTotals([...model.services.values()].map((services) => ({ services })))) {
    const cable = ['power', 'lighting', 'data', 'fire'].includes(t.system);
    const what = t.system === 'data' ? 'Cat 6 cable' : cable ? `Cable ${cableName(rules, t.size)}` : `${t.system === 'ventilation' ? 'Duct' : 'Pipe'} ${pipeName(rules, t.size)}`;
    add(systemInfo(t.system).name, `${what} (with 10 % waste)`, t.length, 'm');
  }
  return out.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
}

const ORDER = ['Groundworks', 'Concrete', 'Walls', 'Structure', 'Roof', 'Doors and windows', 'Finishes', 'Power', 'Lighting', 'Data', 'Fire safety', 'Cold water', 'Hot water', 'Drainage', 'Rainwater', 'Ventilation', 'Heating', 'Gas'];

export const amountText = (q: Quantity): string => (q.unit === 'no.' ? String(q.amount) : q.amount < 10 ? q.amount.toFixed(1) : String(Math.round(q.amount)));

import { Matrix4, type Object3D, type Scene } from 'three';
import type { ProjectDoc } from '../../state/projectStore';
import type { Id } from '../../types/model';
import { holdAt, letGo } from '../objects/movers';
import { ease } from '../objects/timing';
import { buildStages, isFooting, outdoors, roofProgress, stageProgress, staggered, type Stage, type StageKey } from './stages';

/** Shows the building as far as it stands, by hiding and moving what is in the scene. Undone by `restore`. */

interface Actor {
  o: Object3D;
  key: StageKey;
  storey: number;
  /** Place in the order of arrival. */
  order: number;
}

type Entrance = (m: Matrix4, away: number) => void; // away: 1 = not there yet, 0 = in place

const drop = (height: number): Entrance => (m, away) => m.premultiply(shift.makeTranslation(0, height * away, 0));
const grow: Entrance = (m, away) => m.multiply(shift.makeScale(1, Math.max(0.002, 1 - away), 1));
const shift = new Matrix4();

const ENTRANCES: Record<StageKey, Entrance> = {
  footings: drop(-0.6),
  structure: drop(1.8),
  slab: drop(-0.35),
  walls: grow,
  openings: drop(0.5),
  roof: drop(9), // from outside the picture
  services: drop(0),
  furniture: drop(1.1),
  garden: drop(0),
};

export class StageScene {
  private hidden = new Set<Object3D>();
  private held = new Set<Object3D>();
  private stages: Stage[];
  private place = new Map<Id, { storey: number; order: number }>();
  private outside = new Set<Id>();
  private footings = new Set<Id>();

  constructor(private scene: Scene, doc: Pick<ProjectDoc, 'building' | 'site'>) {
    this.stages = buildStages(doc);
    const isOut = outdoors(doc);
    doc.building.floors.forEach((f, storey) => {
      const put = (list: { id: Id }[], at?: (i: number) => number) => list.forEach((x, i) => this.place.set(x.id, { storey, order: at ? at(i) : i }));
      // openings arrive along the walls; furniture sweeps across the plan
      put(f.walls);
      put(f.rooms);
      put(f.openings, (i) => f.walls.findIndex((w) => w.id === f.openings[i].hostWallId) * 100 + f.openings[i].offset);
      put(f.items, (i) => f.items[i].transform.position.x + f.items[i].transform.position.z * 0.6 + f.items[i].transform.position.y * 0.5);
      put(f.structure ?? [], (i) => f.structure![i].from.y * 50 + f.structure![i].from.x + f.structure![i].from.z * 0.3);
      put(f.services?.points ?? []);
      for (const i of f.items) if (isOut(i)) this.outside.add(i.id);
      for (const m of f.structure ?? []) if (isFooting(m.kind)) this.footings.add(m.id);
    });
  }

  beforeGarden(build: number): boolean {
    return build < (this.stages.find((s) => s.key === 'garden')?.from ?? 0);
  }

  /** `build` null: all of it stands. `open`: without ceilings and roof. `services`: show them whatever stage it is. */
  apply(build: number | null, open: boolean, services: boolean): void {
    const actors = this.collect();
    const groups = new Map<string, Actor[]>();
    for (const a of actors) {
      const k = `${a.key}|${a.storey}`;
      groups.set(k, [...(groups.get(k) ?? []), a]);
    }
    for (const list of groups.values()) {
      list.sort((a, b) => a.order - b.order);
      list.forEach((a, i) => {
        const done = build === null || (a.key === 'services' && services) ? 1 : a.key === 'roof' ? roofProgress(this.stages, build) : stageProgress(this.stages, build, a.key, a.storey);
        this.show(a, open && a.key === 'roof' ? 0 : staggered(done, i, list.length));
      });
    }
  }

  private show({ o, key }: Actor, progress: number): void {
    // the unseen lid that keeps the sun out (SkyAndSun.tsx) belongs to a roof in place
    const p = o.userData.helper && progress < 1 ? 0 : progress;
    if (p <= 0) {
      if (o.visible) {
        o.visible = false;
        this.hidden.add(o);
      }
      return;
    }
    if (this.hidden.delete(o)) o.visible = true;
    if (p >= 1) {
      if (this.held.delete(o)) letGo(o);
      return;
    }
    this.held.add(o);
    const away = 1 - ease('smooth', Math.sqrt(p)); // quick start, soft landing
    holdAt(o, () => ENTRANCES[key](o.matrix.compose(o.position, o.quaternion, o.scale), away));
  }

  /** What there is to show now. Collected again each time: React may have added or replaced things. */
  private collect(): Actor[] {
    const out: Actor[] = [];
    const add = (o: Object3D, key: StageKey, storey = -1, order = out.length) => out.push({ o, key, storey, order });
    const visit = (o: Object3D) => {
      const { ref, stage } = o.userData;
      if (stage) {
        // things made of several pieces come in one by one
        const pieces = stage === 'services' ? o.children.flatMap((c) => (c.children.length > 1 && !c.userData.ref ? c.children : [c])) : [o];
        const storey = o.userData.storey ?? -1;
        return void pieces.forEach((c) => add(c, stage, storey));
      }
      if (!ref) return void o.children.forEach(visit);
      const at = this.place.get(ref.id) ?? { storey: 0, order: 0 };
      switch (ref.type) {
        case 'wall': return void add(o, 'walls', at.storey, at.order);
        case 'opening': return void add(o, 'openings', at.storey, at.order);
        case 'item': return void add(o, this.outside.has(ref.id) ? 'garden' : 'furniture', -1, at.storey * 1000 + at.order);
        case 'member': return void (this.footings.has(ref.id) ? add(o, 'footings', -1, at.order) : add(o, 'structure', at.storey, at.order));
        case 'zone': case 'fence': case 'marking': return void add(o, 'garden', -1, ref.type === 'zone' ? -1e3 + out.length : 1e4 + out.length);
        case 'servicePoint': return void add(o, 'services', -1, at.order);
        case 'room':
          for (const c of o.children) {
            // a ceiling below another storey goes in with that storey's floor
            const last = !this.stages.some((s) => s.key === 'slab' && s.storey === at.storey + 1);
            if (c.userData.surface !== 'ceiling') add(c, 'slab', at.storey, at.order);
            else if (last) add(c, 'roof', -1, -1);
            else add(c, 'slab', at.storey + 1, -1);
          }
      }
    };
    visit(this.scene);
    return out;
  }

  restore(): void {
    for (const o of this.hidden) o.visible = true;
    for (const o of this.held) letGo(o);
    this.hidden.clear();
    this.held.clear();
  }
}

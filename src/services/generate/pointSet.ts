import type { Id, ServicePoint, Vec2 } from '../../types/model';
import { dist } from '../../geometry/vec';
import { facing, type Spot, type Storey, type Taken } from '../house';
import { kindOf } from '../kinds';

/** Points of one storey while they are being worked out. Ids are counted per kind, so the same plan always gives the same ids. */
export class PointSet {
  points: ServicePoint[] = [];
  private counts = new Map<string, number>();
  private used: Set<Id>;

  constructor(readonly storey: Storey, private kept: ServicePoint[]) {
    this.used = new Set(kept.map((p) => p.id));
  }

  /** What already sits on the walls and ceiling, hand-placed points included. */
  get taken(): Taken[] {
    return [...this.points, ...this.kept].map((p) => ({ at: { x: p.position.x, y: p.position.z }, y: p.position.y }));
  }

  add(kind: string, at: Vec2, y: number, out: Vec2 | null, more: Partial<ServicePoint> = {}): ServicePoint {
    const info = kindOf(kind);
    const round = (v: number) => Math.round(v * 1000) / 1000;
    const p: ServicePoint = {
      id: this.nextId(kind),
      system: info.system,
      kind,
      position: { x: round(at.x), y: round(y), z: round(at.y) },
      rotationY: out ? facing(out) : 0,
      ...(info.load !== undefined && { load: info.load }),
      ...more,
      auto: true,
    };
    this.points.push(p);
    return p;
  }

  onWall(kind: string, spot: Spot, y: number, more: Partial<ServicePoint> = {}): ServicePoint {
    return this.add(kind, spot.at, y, spot.out, { wallId: spot.face.wall.id, ...more });
  }

  of(...kinds: string[]): ServicePoint[] {
    return [...this.points, ...this.kept].filter((p) => kinds.includes(p.kind));
  }

  private nextId(kind: string): Id {
    for (;;) {
      const n = (this.counts.get(kind) ?? 0) + 1;
      this.counts.set(kind, n);
      const id = `${this.storey.floor.id}.${kind}.${n}`;
      if (!this.used.has(id)) return id;
    }
  }
}

export const planOf = (p: Pick<ServicePoint, 'position'>): Vec2 => ({ x: p.position.x, y: p.position.z });

/**
 * Hand-placed points win: each one replaces the proposed point it came from, the one of the same kind that serves the same
 * item or else the nearest within reach.
 */
export function mergeKept(proposed: ServicePoint[], kept: ServicePoint[]): ServicePoint[] {
  const left = [...proposed];
  for (const k of kept) {
    let best = -1;
    let bestD = 5;
    left.forEach((p, i) => {
      if (p.kind !== k.kind) return;
      const d = k.itemId && p.itemId ? (k.itemId === p.itemId ? 0 : Infinity) : dist(planOf(p), planOf(k));
      if (d < bestD) [best, bestD] = [i, d];
    });
    if (best >= 0) left.splice(best, 1);
  }
  return [...left, ...kept];
}

import { useProjectStore } from '../state/projectStore';
import type { Id, StructuralMember, SurfaceMarking, Vec2 } from '../types/model';

/** Changes to several members or markings at once. */

export const moveMember = (m: StructuralMember, dx: number, dy: number, dz = 0): StructuralMember => ({
  ...m,
  auto: false,
  from: { x: m.from.x + dx, y: m.from.y + dz, z: m.from.z + dy },
  to: { x: m.to.x + dx, y: m.to.y + dz, z: m.to.z + dy },
});

export const moveMarking = (m: SurfaceMarking, dx: number, dy: number): SurfaceMarking => ({ ...m, points: m.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) });

export function changeMembers(floorId: Id, ids: Iterable<Id>, change: (m: StructuralMember) => StructuralMember): void {
  const chosen = new Set(ids);
  const { doc, setStructure } = useProjectStore.getState();
  const list = doc.building.floors.find((f) => f.id === floorId)?.structure ?? [];
  if (list.some((m) => chosen.has(m.id))) setStructure(floorId, list.map((m) => (chosen.has(m.id) ? change(m) : m)));
}

export function changeMarkings(ids: Iterable<Id>, change: (m: SurfaceMarking) => SurfaceMarking): void {
  const chosen = new Set(ids);
  const { doc, setMarkings } = useProjectStore.getState();
  const list = doc.site.markings ?? [];
  if (list.some((m) => chosen.has(m.id))) setMarkings(list.map((m) => (chosen.has(m.id) ? change(m) : m)));
}

/** Turns points round their common middle. */
export function turnMarkings(list: SurfaceMarking[], degrees: number): Map<Id, Vec2[]> {
  const all = list.flatMap((m) => m.points);
  const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)];
  const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const a = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return new Map(list.map((m) => [m.id, m.points.map((p) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos }))]));
}

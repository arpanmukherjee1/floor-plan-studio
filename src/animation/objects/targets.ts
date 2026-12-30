import { partsExtents } from '../../objects/bounds';
import type { AnimationTrack, CustomObject, CustomPart, Id, ObjectAnimation, Vec3 } from '../../types/model';

/** What a movement acts on, and keeping movements attached while the object is edited. No three.js. */

export type Target = AnimationTrack['target'];

export const targetKey = (t: Target): string => (t.kind === 'part' ? `part ${t.id}` : t.kind === 'group' ? `group ${t.name}` : 'object');
export const sameTarget = (a: Target, b: Target): boolean => targetKey(a) === targetKey(b);

export function partsOf(target: Target, parts: CustomPart[]): CustomPart[] {
  if (target.kind === 'object') return parts;
  return parts.filter((p) => (target.kind === 'part' ? p.id === target.id : p.group === target.name));
}

export function targetName(target: Target, parts: CustomPart[]): string {
  if (target.kind === 'object') return 'Whole object';
  return target.kind === 'group' ? target.name : (parts.find((p) => p.id === target.id)?.name ?? 'Missing part');
}

/** Centre of a target's bounding box: the point it turns around unless told otherwise. */
export function centreOf(parts: CustomPart[]): Vec3 {
  const { min, max } = partsExtents(parts);
  return { x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 };
}

/** What to animate for a set of selected parts: the group when all of one is selected, a part, or everything. */
export function targetFor(selected: Id[], parts: CustomPart[]): Target | null {
  if (!selected.length) return { kind: 'object' };
  if (selected.length === 1) return { kind: 'part', id: selected[0] };
  const name = parts.find((p) => p.id === selected[0])?.group;
  const all = parts.filter((p) => name && p.group === name);
  return all.length === selected.length && all.every((p) => selected.includes(p.id)) ? { kind: 'group', name: name! } : null;
}

function mapTracks(a: ObjectAnimation | undefined, fn: (t: AnimationTrack) => AnimationTrack): ObjectAnimation | undefined {
  return a && { ...a, tracks: a.tracks.map(fn) };
}

/** The parts got other ids (a copy of the object). */
export const withPartIds = (a: ObjectAnimation | undefined, ids: Map<Id, Id>) =>
  mapTracks(a, (t) => (t.target.kind === 'part' ? { ...t, target: { kind: 'part', id: ids.get(t.target.id) ?? t.target.id } } : t));

export const withGroupName = (a: ObjectAnimation | undefined, from: string, to: string) =>
  mapTracks(a, (t) => (t.target.kind === 'group' && t.target.name === from ? { ...t, target: { kind: 'group', name: to } } : t));

/** All parts moved together, so the turning points move along. */
export const shifted = (a: ObjectAnimation | undefined, d: Vec3) =>
  mapTracks(a, (t) => (t.pivot ? { ...t, pivot: { x: t.pivot.x + d.x, y: t.pivot.y + d.y, z: t.pivot.z + d.z } } : t));

/** Drop movements of parts and groups that are gone. */
export function pruned(o: CustomObject): CustomObject {
  if (!o.animation) return o;
  const tracks = o.animation.tracks.filter((t) => t.target.kind === 'object' || partsOf(t.target, o.parts).length);
  if (tracks.length === o.animation.tracks.length) return o;
  return { ...o, animation: tracks.length ? { ...o.animation, tracks } : undefined };
}

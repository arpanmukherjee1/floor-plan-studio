import type { CustomPart, Id, Vec2, Vec3 } from '../../types/model';
import { newId } from '../../lib/id';
import { AXES, partExtents, partsExtents } from '../bounds';
import { rotateEuler } from '../geometry/cage';

/** Pure layout operations on parts: mirror, arrays, align, drop to floor. Units: metres, radians. */

export type AxisName = 'x' | 'y' | 'z';

export const shift = (p: CustomPart, d: Partial<Vec3>): CustomPart => ({
  ...p,
  position: { x: p.position.x + (d.x ?? 0), y: p.position.y + (d.y ?? 0), z: p.position.z + (d.z ?? 0) },
});

export const copyPart = (p: CustomPart): CustomPart => ({ ...p, id: newId() });

/** "Leg", "Leg 2", "Leg 3": the first of the row that is still free. */
function freeName(name: string, taken: Set<string>): string {
  const base = name.replace(/ \d+$/, '');
  let out = name;
  for (let n = 2; taken.has(out); n++) out = `${base} ${n}`;
  taken.add(out);
  return out;
}

/** Give each batch of copies names and group names that `existing` parts don't use yet. */
export function nameCopies(batches: CustomPart[][], existing: CustomPart[]): CustomPart[] {
  const names = new Set(existing.map((p) => p.name));
  const groups = new Set(existing.flatMap((p) => p.group ?? []));
  return batches.flatMap((batch) => {
    const renamed = new Map<string, string>();
    for (const { group } of batch) if (group && !renamed.has(group)) renamed.set(group, freeName(group, groups));
    return batch.map((p) => ({ ...p, name: freeName(p.name, names), ...(p.group && { group: renamed.get(p.group) }) }));
  });
}

/** Parts that move together with the given ones. */
export function withGroups(parts: CustomPart[], ids: Id[]): Id[] {
  const groups = new Set(parts.flatMap((p) => (ids.includes(p.id) && p.group) || []));
  return parts.filter((p) => ids.includes(p.id) || (p.group && groups.has(p.group))).map((p) => p.id);
}

const SIDES: Record<string, string> = { left: 'right', right: 'left', Left: 'Right', Right: 'Left', front: 'back', back: 'front', Front: 'Back', Back: 'Front' };

/** "Arm left" mirrored is "Arm right". */
export const mirrorName = (name: string, axis: 'x' | 'z'): string =>
  name.replace(axis === 'x' ? /\b(left|right)\b/i : /\b(front|back)\b/i, (s) => SIDES[s] ?? s);

/** Mirror image across the object's centre plane (x = left/right, z = front/back). */
export function mirrorPart(p: CustomPart, axis: 'x' | 'z'): CustomPart {
  const { rotation: r, position } = p;
  const out: CustomPart = {
    ...p,
    position: { ...position, [axis]: -position[axis] },
    rotation: axis === 'x' ? { x: r.x, y: -r.y, z: -r.z } : { x: -r.x, y: -r.y, z: r.z },
    twist: -p.twist,
    bend: axis === 'z' ? -p.bend : p.bend,
  };
  if (p.mesh) {
    const a = axis === 'x' ? 0 : 2;
    out.mesh = {
      positions: p.mesh.positions.map((v, i) => (i % 3 === a ? -v : v)),
      faces: p.mesh.faces.map((f) => [...f].reverse()),
    };
  }
  if (p.profile && p.shape === 'extrude' && axis === 'x') out.profile = p.profile.map((q): Vec2 => ({ x: 1 - q.x, y: q.y })).reverse();
  return out;
}

/** `count` in a row with the original first. One batch per copy. */
export function linearArray(parts: CustomPart[], count: number, step: Vec3): CustomPart[][] {
  return Array.from({ length: count - 1 }, (_, i) => {
    const k = i + 1;
    return parts.map((p) => shift(copyPart(p), { x: step.x * k, y: step.y * k, z: step.z * k }));
  });
}

/** Copies around the object's vertical centre line, evenly spaced over a full turn. */
export function radialArray(parts: CustomPart[], count: number): CustomPart[][] {
  return Array.from({ length: count - 1 }, (_, i) => parts.map((p) => turnAboutCentre(copyPart(p), ((i + 1) / count) * 2 * Math.PI)));
}

export function turnAboutCentre(p: CustomPart, angle: number): CustomPart {
  const turn = { x: 0, y: angle, z: 0 };
  const [x, y, z] = rotateEuler([p.position.x, p.position.y, p.position.z], turn);
  // columns of Ry(angle) * R, then back to XYZ Euler angles
  const [ex, ey, ez] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => rotateEuler(rotateEuler(v, p.rotation), turn));
  const ry = Math.asin(Math.max(-1, Math.min(1, ez[0])));
  const locked = Math.abs(ez[0]) > 0.99999;
  const rotation = locked
    ? { x: Math.atan2(ey[2], ey[1]), y: ry, z: 0 }
    : { x: Math.atan2(-ez[1], ez[2]), y: ry, z: Math.atan2(-ey[0], ex[0]) };
  return { ...p, position: { x, y, z }, rotation };
}

export function partsWidth(parts: CustomPart[]): number {
  const { min, max } = partsExtents(parts);
  return max[0] - min[0];
}

export type AlignEdge = 'min' | 'center' | 'max';

/** Line parts up with the selection's edge or middle; a single part lines up with the object centre. */
export function alignParts(parts: CustomPart[], axis: AxisName, edge: AlignEdge): CustomPart[] {
  const i = AXES.indexOf(axis);
  const all = partsExtents(parts);
  const pos = (e: { min: number[]; max: number[] }) => (edge === 'min' ? e.min[i] : edge === 'max' ? e.max[i] : (e.min[i] + e.max[i]) / 2);
  const target = parts.length === 1 && axis !== 'y' ? 0 : pos(all);
  return parts.map((p) => shift(p, { [axis]: target - pos(partExtents(p)) }));
}

/** Move the parts together so the lowest one touches the floor. */
export function dropToFloor(parts: CustomPart[]): CustomPart[] {
  const y = -partsExtents(parts).min[1];
  return parts.map((p) => shift(p, { y }));
}

/** Lower (or lift) the parts together until they rest on whatever is under them, the floor if nothing is. */
export function restOnBelow(parts: CustomPart[], others: CustomPart[]): CustomPart[] {
  const { min, max } = partsExtents(parts);
  const middle = (min[1] + max[1]) / 2;
  const tops = others.map(partExtents)
    .filter((e) => e.max[0] > min[0] && e.min[0] < max[0] && e.max[2] > min[2] && e.min[2] < max[2] && e.max[1] < middle)
    .map((e) => e.max[1]);
  return parts.map((p) => shift(p, { y: Math.max(0, ...tops) - min[1] }));
}

/** Put the footprint's middle on the origin, where the plan expects it. */
export function centreFootprint(parts: CustomPart[]): CustomPart[] {
  const { min, max } = partsExtents(parts);
  return parts.map((p) => shift(p, { x: -(min[0] + max[0]) / 2, z: -(min[2] + max[2]) / 2 }));
}

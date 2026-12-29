import type { CustomPart, Vec2, Vec3 } from '../../types/model';
import { newId } from '../../lib/id';
import { AXES, partExtents, partsExtents } from '../bounds';
import { rotateEuler } from '../geometry/cage';

/** Pure layout operations on parts: mirror, arrays, align, drop to floor. Units: metres, radians. */

export type AxisName = 'x' | 'y' | 'z';

export const shift = (p: CustomPart, d: Partial<Vec3>): CustomPart => ({
  ...p,
  position: { x: p.position.x + (d.x ?? 0), y: p.position.y + (d.y ?? 0), z: p.position.z + (d.z ?? 0) },
});

export const copyPart = (p: CustomPart, suffix = ''): CustomPart => ({ ...p, id: newId(), name: p.name + suffix });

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

/** `count` items in a row, the original first. */
export function linearArray(parts: CustomPart[], count: number, step: Vec3): CustomPart[] {
  return parts.flatMap((p) =>
    Array.from({ length: count - 1 }, (_, i) => {
      const k = i + 1;
      return shift(copyPart(p, ` ${k + 1}`), { x: step.x * k, y: step.y * k, z: step.z * k });
    }),
  );
}

/** Copies around the object's vertical centre line, evenly spaced over a full turn. */
export function radialArray(parts: CustomPart[], count: number): CustomPart[] {
  return parts.flatMap((p) =>
    Array.from({ length: count - 1 }, (_, i) => turnAboutCentre(copyPart(p, ` ${i + 2}`), ((i + 1) / count) * 2 * Math.PI)),
  );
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

/** Put the footprint's middle on the origin, where the plan expects it. */
export function centreFootprint(parts: CustomPart[]): CustomPart[] {
  const { min, max } = partsExtents(parts);
  return parts.map((p) => shift(p, { x: -(min[0] + max[0]) / 2, z: -(min[2] + max[2]) / 2 }));
}

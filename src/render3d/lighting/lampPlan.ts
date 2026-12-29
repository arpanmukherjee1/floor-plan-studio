/** Which lamps are lit and where. Pure maths (no three.js). */
import type { CustomObject, Floor, MaterialDef, PlacedItem } from '../../types/model';
import { itemElevation } from '../../catalog/placement';
import { getFixture } from '../items/fixtures';

export interface Lamp {
  id: string;
  position: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
}

export function lampsOf(floors: Floor[], customObjects: CustomObject[] = [], materials: MaterialDef[] = []): Lamp[] {
  return floors.flatMap((f) => f.items.flatMap((it) => lampOf(it, f, customObjects, materials)));
}

function lampOf(it: PlacedItem, floor: Floor, customObjects: CustomObject[], materials: MaterialDef[]): Lamp[] {
  const f = getFixture(it, customObjects, materials);
  if (!f) return [];
  const { position: p, rotationY: r, scale: s } = it.transform;
  const x = f.pos[0] * s.x;
  const z = f.pos[2] * s.z;
  // plan rotation r is world rotation.y = -r
  return [
    {
      id: it.id,
      position: [p.x + x * Math.cos(r) - z * Math.sin(r), itemElevation(it, floor, customObjects) + f.pos[1] * s.y, p.z + x * Math.sin(r) + z * Math.cos(r)],
      color: f.color,
      intensity: f.intensity,
      distance: f.distance,
    },
  ];
}

/** The lamps that matter most from `eye`, nearest first. */
export function nearestLamps(lamps: Lamp[], eye: { x: number; y: number; z: number }, count: number): Lamp[] {
  const d = (l: Lamp) => Math.hypot(l.position[0] - eye.x, (l.position[1] - eye.y) * 2, l.position[2] - eye.z);
  return [...lamps].sort((a, b) => d(a) - d(b)).slice(0, count);
}

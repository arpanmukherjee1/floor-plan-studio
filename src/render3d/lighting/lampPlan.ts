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

/**
 * `next` in an order that leaves every lamp in the slot it had, as far as it stays among the first `shadowed` or
 * among the rest: a light that does not move keeps its shadow map.
 */
export function keepSlots(before: Lamp[], next: Lamp[], shadowed: number): Lamp[] {
  const settle = (from: number, to: number) => {
    const wanted = next.slice(from, to);
    const slots = wanted.map((_, i) => wanted.find((l) => l.id === before[from + i]?.id));
    const fresh = wanted.filter((l) => !slots.includes(l));
    return slots.map((l) => l ?? fresh.shift()!);
  };
  return [...settle(0, shadowed), ...settle(shadowed, next.length)];
}

const STAY = 1; // m a lamp must be nearer to take the place of one in use, or two equally near ones would keep swapping

/** The lamps that matter most from `eye`, nearest first. Those in `used` are preferred a little, the first most. */
export function nearestLamps(lamps: Lamp[], eye: { x: number; y: number; z: number }, count: number, used: Lamp[] = [], shadowed = 0): Lamp[] {
  const bonus = new Map(used.map((l, i) => [l.id, i < shadowed ? 2 * STAY : STAY]));
  const d = (l: Lamp) => Math.hypot(l.position[0] - eye.x, (l.position[1] - eye.y) * 2, l.position[2] - eye.z) - (bonus.get(l.id) ?? 0);
  return [...lamps].sort((a, b) => d(a) - d(b)).slice(0, count);
}

/** Which lamps are lit and where. Pure maths (no three.js). */
import type { Floor, PlacedItem } from '../../types/model';
import { itemElevation } from '../../catalog/placement';
import type { Fixture } from '../items/fixtures';

export interface Lamp {
  id: string;
  position: [number, number, number];
  color: string;
  intensity: number;
  distance: number;
}

export function lampsOf(floors: Floor[], fixture: (catalogId: string) => Fixture | null): Lamp[] {
  return floors.flatMap((f) => f.items.flatMap((it) => lampOf(it, f, fixture)));
}

function lampOf(it: PlacedItem, floor: Floor, fixture: (id: string) => Fixture | null): Lamp[] {
  const f = it.source.kind === 'catalog' ? fixture(it.source.catalogItemId) : null;
  if (!f) return [];
  const { position: p, rotationY: r, scale: s } = it.transform;
  const x = f.pos[0] * s.x;
  const z = f.pos[2] * s.z;
  // plan rotation r is world rotation.y = -r
  return [
    {
      id: it.id,
      position: [p.x + x * Math.cos(r) - z * Math.sin(r), itemElevation(it, floor) + f.pos[1] * s.y, p.z + x * Math.sin(r) + z * Math.cos(r)],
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

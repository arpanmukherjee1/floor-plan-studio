/**
 * The point lights that stand in for lamps (Lamps.tsx), and what they are needed for besides the view: while a room
 * is baked they stand at that room's lamps. So every room's light includes its own lamps wherever the viewer is,
 * and walking, which moves the pool, never calls for a new bake.
 */
import type { PointLight } from 'three';
import { nearestLamps, type Lamp } from './lampPlan';

/** Fixture intensity -> scene light units (see sunPosition.ts). Lamps read as "on" by day, and lead at night. */
export const LAMP_SCALE = 0.075;

export const lampPool = {
  lights: [] as PointLight[],
  /** Every lamp in the scene, not only those that have a light right now. */
  lamps: [] as Lamp[],
};

export function aimLight(light: PointLight, lamp: Lamp | undefined): void {
  light.position.set(...(lamp?.position ?? ([0, -50, 0] as const)));
  light.color.set(lamp?.color ?? '#ffffff');
  light.intensity = (lamp?.intensity ?? 0) * LAMP_SCALE;
  light.distance = lamp?.distance ?? 1;
  light.updateMatrixWorld();
}

/**
 * Lets the pool light one room at a time. Shadow maps belong to where the lights were, so lamps cast none
 * meanwhile, and lamps next door are off, as they would shine through the wall. Call the result to undo.
 */
export function borrowPool(roomOf: (at: { x: number; y: number }) => number): { light: (room: number) => void; giveBack: () => void } {
  const { lights, lamps } = lampPool;
  const before = lights.map((l) => ({ position: l.position.clone(), color: l.color.clone(), intensity: l.intensity, distance: l.distance, shadow: l.shadow.intensity }));
  const byRoom = new Map<number, Lamp[]>();
  for (const lamp of lamps) {
    const room = roomOf({ x: lamp.position[0], y: lamp.position[2] });
    byRoom.set(room, [...(byRoom.get(room) ?? []), lamp]);
  }
  for (const [room, all] of byRoom) {
    const mean = [0, 1, 2].map((k) => all.reduce((sum, l) => sum + l.position[k], 0) / all.length);
    byRoom.set(room, nearestLamps(all, { x: mean[0], y: mean[1], z: mean[2] }, lights.length));
  }
  lights.forEach((l) => (l.shadow.intensity = 0));
  let lit = NaN;
  return {
    light(room) {
      if (room === lit) return;
      lit = room;
      lights.forEach((l, i) => aimLight(l, byRoom.get(room)?.[i]));
    },
    giveBack() {
      lights.forEach((l, i) => {
        const b = before[i];
        l.position.copy(b.position);
        l.color.copy(b.color);
        Object.assign(l, { intensity: b.intensity, distance: b.distance });
        l.shadow.intensity = b.shadow;
        l.updateMatrixWorld();
      });
    },
  };
}

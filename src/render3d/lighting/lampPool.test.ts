import { PointLight, Scene } from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import type { Lamp } from './lampPlan';
import { aimLight, borrowPool, lampPool } from './lampPool';
import { sceneSignature } from './sceneSignature';

const lamp = (id: string, x: number): Lamp => ({ id, position: [x, 2, 0], color: '#ffcc99', intensity: 10, distance: 5 });
const roomOf = ({ x }: { x: number }) => (x < 5 ? 1 : 2);

afterEach(() => Object.assign(lampPool, { lights: [], lamps: [] }));

describe('the lamp pool', () => {
  it('lights each room with its own lamps while baking, then goes back', () => {
    const lights = [new PointLight(), new PointLight()];
    Object.assign(lampPool, { lights, lamps: [lamp('a', 1), lamp('b', 2), lamp('far', 9)] });
    aimLight(lights[0], lampPool.lamps[0]);
    aimLight(lights[1], lampPool.lamps[1]);
    const pool = borrowPool(roomOf);
    pool.light(2);
    expect(lights.map((l) => l.position.x)).toContain(9);
    expect(lights.filter((l) => l.intensity > 0)).toHaveLength(1); // next door is off
    expect(lights[0].shadow.intensity).toBe(0);
    pool.giveBack();
    expect(lights.map((l) => l.position.x)).toEqual([1, 2]);
    expect(lights[0].shadow.intensity).toBe(1);
    expect(lights[1].intensity).toBeGreaterThan(0);
  });

  it('may follow the viewer without counting as a change of the scene', () => {
    const scene = new Scene();
    const light = new PointLight();
    light.userData.pool = true;
    scene.add(light);
    aimLight(light, lamp('a', 1));
    scene.updateMatrixWorld();
    const before = sceneSignature(scene);
    aimLight(light, lamp('b', 2));
    const after = sceneSignature(scene);
    expect(after.content).toBe(before.content);
    expect(after.pool).not.toBe(before.pool);
  });
});

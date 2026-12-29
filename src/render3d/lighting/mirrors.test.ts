import { Box3, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { screenRect } from './mirrors';

const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 100);
camera.position.set(0, 1.6, 0);
camera.lookAt(0, 1.6, -5);
camera.updateMatrixWorld();
const view = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
const boxAt = (x: number, z: number) => new Box3().setFromCenterAndSize(new Vector3(x, 1.6, z), new Vector3(0.8, 0.8, 0.02));

describe('screenRect', () => {
  it('frames a mirror in the middle of the view', () => {
    const [x0, y0, x1, y1] = screenRect(boxAt(0, -3), view)!;
    expect(x0).toBeCloseTo(-x1);
    expect(y0).toBeCloseTo(-y1);
    expect(y1).toBeGreaterThan(0.2);
    expect(y1).toBeLessThan(0.3);
  });
  it('cuts off what is outside the picture', () => {
    const wide = Math.tan(Math.PI / 6) * (16 / 9) * 3; // half the view's width 3 m away
    expect(screenRect(boxAt(wide, -3), view)![2]).toBe(1);
  });
  it('skips mirrors beside and behind the camera', () => {
    expect(screenRect(boxAt(20, -3), view)).toBeNull();
    expect(screenRect(boxAt(0, 3), view)).toBeNull();
  });
});

import { DirectionalLight, PointLight, Scene, WebGLRenderTarget } from 'three';
import { expect, it } from 'vitest';
import { ShadowKeeper } from './shadowKeeper';

it('redraws only the shadows of lights that moved', () => {
  const scene = new Scene();
  const [sun, lamp] = [new DirectionalLight(), new PointLight()];
  for (const l of [sun, lamp]) {
    l.castShadow = true;
    l.shadow.map = new WebGLRenderTarget(1, 1) as never;
    scene.add(l);
  }
  scene.updateMatrixWorld();
  const keeper = new ShadowKeeper();
  keeper.keepUnmoved(scene); // the first time nothing is known yet
  expect([sun.shadow.autoUpdate, lamp.shadow.autoUpdate]).toEqual([true, true]);
  lamp.position.x = 3;
  scene.updateMatrixWorld();
  keeper.keepUnmoved(scene);
  expect([sun.shadow.autoUpdate, lamp.shadow.autoUpdate]).toEqual([false, true]);
  // drawn elsewhere in between: coming back needs a new map
  lamp.position.x = 5;
  scene.updateMatrixWorld();
  keeper.redrawAll(scene);
  lamp.position.x = 3;
  scene.updateMatrixWorld();
  keeper.keepUnmoved(scene);
  expect([sun.shadow.autoUpdate, lamp.shadow.autoUpdate]).toEqual([false, true]);
  keeper.release();
  expect(sun.shadow.autoUpdate).toBe(true);
});

import { test, expect, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

async function drawRoom(page: Page) {
  await call(page, 'setTool', 'wall');
  for (const [x, z] of [
    [-3, -2],
    [3, -2],
    [3, 2],
    [-3, 2],
    [-3, -2],
  ]) {
    await clickWorld(page, x, z);
    await page.waitForTimeout(480);
  }
  await call(page, 'finishWall');
}

test('switches to the 3D walkthrough and renders', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);

  await page.getByTestId('mode-walkthrough').click();
  await expect(page.getByTestId('scene-3d')).toBeVisible();
  // controls present
  await expect(page.getByTestId('cam-fp')).toBeVisible();
  await expect(page.getByTestId('quality-flat')).toBeVisible();
});

test('first-person walking is blocked by walls', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page); // interior roughly x∈[-3,3], z∈[-2,2]

  await page.getByTestId('mode-walkthrough').click();
  await page.getByTestId('cam-fp').click();
  // wait until first-person controls have mounted (3D chunk lazy-loads)
  await expect.poll(async () => ((await call(page, 'cameraPos')) as { initialized: boolean }).initialized).toBe(true);
  await page.waitForTimeout(100);

  const before = (await call(page, 'cameraPos')) as { x: number; z: number };

  // Walk forward toward the x=3 wall. Duration is generous because the realistic scene renders
  // slowly under headless SwiftShader (movement is frame-rate coupled); the wall still caps x < 2.9.
  await page.keyboard.down('w');
  await page.waitForTimeout(6000);
  await page.keyboard.up('w');

  const pos = (await call(page, 'cameraPos')) as { x: number; z: number };
  expect(pos.x).toBeGreaterThan(before.x + 0.8); // moved forward
  expect(pos.x).toBeLessThan(2.9); // blocked by the wall at x=3 (didn't pass through)
  expect(Math.abs(pos.z)).toBeLessThan(0.6); // stayed on course
});

test('floors are independent', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  const floor1 = (await getState(page)).activeFloorId as string;
  await drawRoom(page);
  expect((await getState(page)).walls).toBe(4);

  const floor2 = (await call(page, 'addFloor')) as string;
  await call(page, 'setActiveFloor', floor2);
  expect((await getState(page)).walls).toBe(0);

  await call(page, 'addWall', 0, 0, 2, 0);
  expect((await getState(page)).walls).toBe(1);

  await call(page, 'setActiveFloor', floor1);
  expect((await getState(page)).walls).toBe(4); // floor 1 untouched
});

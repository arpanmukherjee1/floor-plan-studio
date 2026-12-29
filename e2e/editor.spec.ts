import { test, expect, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

// Konva's double-click detection is time-based (~400ms) and ignores distance, so space
// successive polyline clicks past that window — otherwise two fast clicks read as a
// double-click and finish the wall chain early. Real users never click this fast.
async function drawPoint(page: Page, x: number, z: number) {
  await clickWorld(page, x, z);
  await page.waitForTimeout(480);
}

test('draw a closed 4-wall room with the wall tool', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await call(page, 'setTool', 'wall');
  for (const [x, z] of [
    [0, 0],
    [3, 0],
    [3, 2],
    [0, 2],
    [0, 0],
  ]) {
    await drawPoint(page, x, z);
  }
  await call(page, 'finishWall');

  expect((await getState(page)).walls).toBe(4);
});

test('a drawn wall chain is a single undo step', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await call(page, 'setTool', 'wall');
  for (const [x, z] of [
    [0, 0],
    [3, 0],
    [3, 2],
  ]) {
    await drawPoint(page, x, z);
  }
  await call(page, 'finishWall');
  expect((await getState(page)).walls).toBe(2);

  await call(page, 'undo');
  expect((await getState(page)).walls).toBe(0);
  await call(page, 'redo');
  expect((await getState(page)).walls).toBe(2);
});

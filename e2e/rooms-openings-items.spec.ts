import { test, expect, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

async function drawRoom(page: Page) {
  await call(page, 'setTool', 'wall');
  for (const [x, z] of [
    [-2, -1.5],
    [2, -1.5],
    [2, 1.5],
    [-2, 1.5],
    [-2, -1.5],
  ]) {
    await clickWorld(page, x, z);
    await page.waitForTimeout(480);
  }
  await call(page, 'finishWall');
}

test('a closed loop auto-detects one room', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);

  await expect.poll(async () => (await getState(page)).rooms).toBe(1);
});

test('place a door and a window onto walls', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);

  await call(page, 'setTool', 'door');
  await clickWorld(page, 0, -1.5); // midpoint of the top wall
  expect((await getState(page)).openings).toBe(1);

  await call(page, 'setTool', 'window');
  await clickWorld(page, 2, 0); // midpoint of the right wall
  expect((await getState(page)).openings).toBe(2);
});

test('place, rotate and delete a furniture item', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);

  // place a sofa from the catalog panel
  await page.getByTestId('catalog-sofa.3seat').click();
  await clickWorld(page, 0, 0);
  expect((await getState(page)).items).toBe(1);

  // select it and rotate with the R key
  await call(page, 'setTool', 'select');
  await clickWorld(page, 0, 0);
  await page.keyboard.press('r');
  const item = await call(page, 'firstItem');
  expect(item.rotationY).toBeGreaterThan(0);

  // delete it
  await page.keyboard.press('Delete');
  expect((await getState(page)).items).toBe(0);
});

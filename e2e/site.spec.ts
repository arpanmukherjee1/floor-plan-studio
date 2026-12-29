import { test, expect, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, waitBootstrapped } from './helpers';

const site = async (page: Page) => (await call(page, 'getProject')).site;

async function open(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await page.getByTestId('tab-site').click();
}

/** Clicks each corner, pausing so two clicks never count as a double click. */
async function draw(page: Page, points: [number, number][]) {
  for (const [x, z] of points) {
    await clickWorld(page, x, z);
    await page.waitForTimeout(480);
  }
}

test('draw a deck, edit it, move a corner, delete and undo', async ({ page }) => {
  await open(page);
  await page.getByTestId('site-zone-deck').click();
  await draw(page, [[-3, 1], [1, 1], [1, 4], [-3, 4], [-3, 1]]);
  let zones = (await site(page)).zones;
  expect(zones).toHaveLength(1);
  expect(zones[0]).toMatchObject({ kind: 'deck', materialId: 'mat.wood.deck' });

  // it is selected straight away
  await page.getByTestId('zone-name').fill('Terrace');
  await page.getByTestId('zone-height').fill('0.3');
  await page.getByTestId('zone-height').press('Enter');
  zones = (await site(page)).zones;
  expect(zones[0]).toMatchObject({ name: 'Terrace', height: 0.3 });

  const from = await call(page, 'worldToClient', 1, 4);
  const to = await call(page, 'worldToClient', 2, 5);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  zones = (await site(page)).zones;
  expect(zones[0].boundary).toContainEqual({ x: 2, y: 5 });

  await page.keyboard.press('Delete');
  expect((await site(page)).zones).toHaveLength(0);
  await call(page, 'undo');
  expect((await site(page)).zones).toHaveLength(1);
  await call(page, 'undo');
  expect((await site(page)).zones[0].boundary).toContainEqual({ x: 1, y: 4 });
});

test('drag a zone and draw a hedge with a double click', async ({ page }) => {
  await open(page);
  await page.getByTestId('site-zone-patio').click();
  await draw(page, [[-3, 1], [0, 1], [0, 3], [-3, 3], [-3, 1]]);
  const a = await call(page, 'worldToClient', -1, 1.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 48, a.y, { steps: 6 });
  await page.mouse.up();
  expect((await site(page)).zones[0].boundary).toContainEqual({ x: -2, y: 1 });

  await page.getByTestId('site-fence-hedge').click();
  await draw(page, [[-4, -4]]);
  const end = await call(page, 'worldToClient', 3, -4);
  await page.mouse.dblclick(end.x, end.y);
  const { fences } = await site(page);
  expect(fences).toHaveLength(1);
  expect(fences[0]).toMatchObject({ style: 'hedge', points: [{ x: -4, y: -4 }, { x: 3, y: -4 }] });
  await expect(page.getByTestId('fence-style')).toHaveValue('hedge');
});

test('presets lay out a garden in one undo step and show in 3D', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await call(page, 'loadProject', null);
  await page.getByTestId('site-preset-suburban').click();
  let s = await site(page);
  expect(s.zones.length).toBeGreaterThan(6);
  expect(s.fences.length).toBeGreaterThan(1);
  expect(s.roof.kind).toBe('gable');
  await page.getByTestId('site-preset-modern').click();
  await call(page, 'undo');
  s = await site(page);
  expect(s.roof.kind).toBe('gable');

  await page.getByTestId('site-roof-kind').selectOption('hip');
  await page.getByTestId('site-facade').click();
  await page.getByTestId('pick-mat.brick.white').click();
  expect(await site(page)).toMatchObject({ facadeMaterialId: 'mat.brick.white', roof: { kind: 'hip' } });

  await call(page, 'setMode', 'walkthrough');
  await call(page, 'toggleRoof');
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 40_000 }).toBe(true);
  await page.waitForTimeout(1500);
  expect(errors).toEqual([]);
});

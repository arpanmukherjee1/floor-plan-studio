import { test, expect, type Page } from '@playwright/test';
import type { Project } from '../src/types/model';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

/** Closing the tab must not cost anything: reload in the middle of things and go on. */

const shot = async (page: Page, name: string) => {
  if (process.env.SCAN_SHOTS) await page.screenshot({ path: `${process.env.SCAN_SHOTS}/${name}.png` });
};

async function open(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
}

async function reload(page: Page) {
  await page.reload();
  await waitBootstrapped(page);
}

const saved = (page: Page) => expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');

test('a half-drawn wall goes on after a reload', async ({ page }) => {
  await open(page);
  await call(page, 'setTool', 'wall');
  await clickWorld(page, 0, 0);
  await page.waitForTimeout(500); // quicker is a double click, which ends the drawing
  await clickWorld(page, 3, 0);
  await expect.poll(async () => (await getState(page)).walls).toBe(1);
  await saved(page);
  await reload(page);
  expect(await getState(page)).toMatchObject({ mode: 'design', tool: 'wall', walls: 1 });
  await clickWorld(page, 3, 2);
  await expect.poll(async () => (await getState(page)).walls).toBe(2);
  const walls = ((await call(page, 'getProject')) as Project).building.floors[0].walls;
  expect(walls[1].start).toEqual(walls[0].end);
});

test('the 3D view comes back on the same storey from the same place', async ({ page }) => {
  await open(page);
  await call(page, 'addWall', 0, 0, 5, 0);
  const upstairs = await call(page, 'addFloor');
  await call(page, 'setActiveFloor', upstairs);
  await call(page, 'setMode', 'walkthrough');
  await expect.poll(() => call(page, 'cameraReady')).toBe(true);
  await page.waitForTimeout(500);
  await call(page, 'setCamera', [4, 5, 6], [1, 3, 1]);
  await page.waitForTimeout(1500);
  await saved(page);
  await reload(page);
  expect(await getState(page)).toMatchObject({ mode: 'walkthrough', activeFloorId: upstairs });
  await expect.poll(async () => ((await call(page, 'cameraView')) as { position: number[] } | null)?.position.map(Math.round), { timeout: 20_000 }).toEqual([4, 5, 6]);
});

/** Start the demo walk and close the page once a part of it is stored. */
async function interruptWalk(page: Page) {
  await open(page);
  await call(page, 'setMode', 'scan');
  await page.getByTestId('scan-demo').click();
  await expect.poll(async () => !!(await call(page, 'scanUnfinished'))?.walk, { timeout: 60_000, intervals: [50] }).toBe(true);
  await expect(page.getByTestId('capture-finish')).toBeVisible(); // still walking
  await reload(page);
  await expect(page.getByTestId('scan-unfinished')).toBeVisible();
}

test('an interrupted walk goes on and ends in the same plan', async ({ page }) => {
  test.setTimeout(240_000);
  await interruptWalk(page);
  await shot(page, 'unfinished');
  await page.getByTestId('unfinished-walk').click();
  await expect(page.getByTestId('scan-guidance')).toContainText('Finding where you left off');
  await shot(page, 'finding');
  await expect(page.getByTestId('scan-guidance')).not.toContainText('Finding where you left off', { timeout: 60_000 });
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 150_000 });
  await page.waitForTimeout(1500);
  await shot(page, 'resumed-review');

  // corrections survive too, with their undo steps
  const box = page.getByTestId('row-item').first().getByRole('checkbox');
  await box.uncheck();
  await page.waitForTimeout(1000);
  await reload(page);
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 20_000 });
  await expect(box).not.toBeChecked();
  await page.getByTestId('review-undo').click();
  await expect(box).toBeChecked();

  await page.getByTestId('create-plan').click();
  await expect.poll(async () => (await getState(page)).rooms).toBe(2);
  expect(await getState(page)).toMatchObject({ walls: 5, openings: 4 });

  // done: nothing is offered any more
  await call(page, 'setMode', 'scan');
  await expect(page.getByTestId('scan-demo')).toBeVisible();
  await expect.poll(() => call(page, 'scanUnfinished')).toBeNull();
  await expect(page.getByTestId('scan-unfinished')).toHaveCount(0);
});

test('a plan can be made from half a walk, or the walk discarded', async ({ page }) => {
  test.setTimeout(240_000);
  await interruptWalk(page);
  await page.getByTestId('unfinished-build').click();
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 100_000 });
  await expect(page.getByTestId('draft-wall').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'half-review');

  await page.getByTestId('review-back').click();
  await expect(page.getByTestId('unfinished-review')).toBeVisible();
  await expect(page.getByTestId('unfinished-walk')).toBeVisible();
  await page.getByTestId('unfinished-discard').click();
  await expect(page.getByTestId('scan-unfinished')).toBeVisible(); // asks once more
  await page.getByTestId('unfinished-discard').click();
  await expect(page.getByTestId('scan-unfinished')).toHaveCount(0);
  await reload(page);
  await expect(page.getByTestId('scan-demo')).toBeVisible();
  await expect.poll(() => call(page, 'scanUnfinished')).toBeNull();
});

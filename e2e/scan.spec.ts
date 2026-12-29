import { test, expect, type Page } from '@playwright/test';
import { call, freshProject, getState, waitBootstrapped } from './helpers';

/** Phone scan with the simulated walk: capture screen -> review -> plan -> 3D. A real phone is not tested here. */

const shot = async (page: Page, name: string) => {
  if (process.env.SCAN_SHOTS) await page.screenshot({ path: `${process.env.SCAN_SHOTS}/${name}.png` });
};

async function openDemoReview(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await call(page, 'setMode', 'scan');
  await expect(page.getByTestId('scan-demo')).toBeVisible();
  await shot(page, 'home');
  await page.getByTestId('scan-demo').click();
  await expect(page.getByTestId('capture-screen')).toBeVisible();
  if (process.env.SCAN_SHOTS) {
    await page.waitForTimeout(4000);
    await shot(page, 'capture');
  }
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 100_000 });
}

test('demo scan becomes an editable plan with a 3D view', async ({ page }) => {
  test.setTimeout(180_000);
  await openDemoReview(page);
  await expect(page.getByTestId('draft-wall').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'review');

  // correct something: leave one piece of furniture out, then undo
  const box = page.getByTestId('row-item').first().getByRole('checkbox');
  await box.uncheck();
  await page.getByTestId('review-undo').click();
  await expect(box).toBeChecked();

  // one real measurement rescales the whole scan
  const before = (await call(page, 'scanReview')) as { height: number };
  await page.getByTestId('scan-dimension').first().click();
  await page.getByTestId('measure-input').fill('5.20 m');
  await shot(page, 'measure');
  await page.getByTestId('measure-apply').click();
  expect(((await call(page, 'scanReview')) as { height: number }).height).not.toBe(before.height);
  await page.getByTestId('review-undo').click();

  await page.getByTestId('review-view-3d').click();
  await expect(page.getByTestId('scan-view-3d')).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, 'scan3d');
  await page.getByTestId('review-view-plan').click();

  await page.getByTestId('create-plan').click();
  await expect(page.getByTestId('canvas-2d')).toBeVisible();
  await expect.poll(async () => (await getState(page)).rooms).toBe(2);
  const state = await getState(page);
  expect(state.walls).toBe(5);
  expect(state.openings).toBe(4);
  expect(state.items).toBeGreaterThanOrEqual(7);
  await page.waitForTimeout(2500);
  await shot(page, 'plan');

  if (process.env.SCAN_SHOTS)
    (await import('node:fs')).writeFileSync(`${process.env.SCAN_SHOTS}/project.json`, JSON.stringify(await call(page, 'getProject')));

  // the scan stays available as a reference, in 2D and 3D
  await page.getByTestId('scan-toggle').click();
  await page.waitForTimeout(2500);
  await shot(page, 'plan-scan');
  await call(page, 'setMode', 'walkthrough');
  await expect(page.getByTestId('scene-3d')).toBeVisible();
  await expect(page.getByTestId('scan-reference')).toBeVisible();
  await page.waitForTimeout(3000);
  await shot(page, 'walk-scan');
  await page.getByTestId('scan-toggle').click();
  await page.waitForTimeout(500);
  await shot(page, 'walk');

  // the whole import is one undo step (after the two toggles)
  await call(page, 'undo');
  await call(page, 'undo');
  await call(page, 'undo');
  expect((await getState(page)).walls).toBe(0);
  expect((await getState(page)).canUndo).toBe(false);
});

test('a saved scan opens again and goes onto a new floor', async ({ page }) => {
  test.setTimeout(180_000);
  await openDemoReview(page);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('scan-save').click()]);
  const file = await download.path();
  await call(page, 'addWall', 0, 0, 2, 0); // the floor is no longer empty
  await page.getByTestId('review-back').click();
  await page.getByTestId('scan-file-input').setInputFiles({
    name: 'from-phone.fpscan.txt',
    mimeType: 'text/plain',
    buffer: (await import('node:fs')).readFileSync(file),
  });
  await expect(page.getByTestId('scan-review')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('plan-target')).toHaveValue('new');
  await page.getByTestId('create-plan').click();
  await expect.poll(async () => (await getState(page)).floors).toBe(2);
  expect((await getState(page)).walls).toBe(5);
});

test('the short phone address opens the scan screen', async ({ page }) => {
  await page.goto('/scan/index.html');
  await expect(page.getByTestId('scan-demo')).toBeVisible();
});

test('files that are not scans are refused with a reason', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'setMode', 'scan');
  await page.getByTestId('scan-file-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.getByTestId('scan-error')).toContainText('not a scan');
});

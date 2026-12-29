import { test, expect } from '@playwright/test';
import { call, waitBootstrapped } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null); // the sample
  await page.getByTestId('mode-walkthrough').click();
  await expect.poll(() => call(page, 'cameraReady')).toBe(true);
});

test('sky, time of day and saved views', async ({ page }) => {
  await page.getByTestId('lighting-open').click();
  await page.getByTestId('sky-night').click();
  await expect(page.getByTestId('time-of-day')).toHaveValue('22');
  await page.getByTestId('time-of-day').fill('9');
  await expect(page.getByTestId('time-of-day')).toHaveValue('9');

  await page.getByTestId('cam-fp').click();
  const x = async () => ((await call(page, 'cameraPos')) as { x: number }).x;
  await expect.poll(async () => ((await call(page, 'cameraPos')) as { initialized: boolean }).initialized).toBe(true);
  await call(page, 'setCamera', [1, 1.6, 1], [4, 1.1, 5.5]);
  await page.getByTestId('view-save').click();
  await call(page, 'setCamera', [4, 1.6, 4], [1, 1, 1]);
  expect(await x()).toBeGreaterThan(3);
  await page.getByTestId('view-go').click();
  await expect.poll(x).toBeLessThan(1.2);
  await page.getByTestId('view-delete').click();
  await expect(page.getByTestId('view-go')).toHaveCount(0);
});

test('photo mode opens, or explains why it cannot, and closes again', async ({ page }) => {
  await page.getByTestId('photo-open').click();
  await expect(page.getByTestId('photo-panel').or(page.getByTestId('photo-problem'))).toBeVisible();
  await page.getByTestId('photo-close').click();
  await expect(page.getByTestId('photo-view')).toHaveCount(0);
  await expect(page.getByTestId('photo-open')).toBeVisible();
});

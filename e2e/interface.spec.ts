import { test, expect } from '@playwright/test';
import { call, getState, waitBootstrapped } from './helpers';

test('modes, side panel tabs and theme', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null);
  for (const mode of ['walkthrough', 'objects', 'scan', 'design']) {
    await page.getByTestId(`mode-${mode}`).click();
    expect((await getState(page)).mode).toBe(mode);
  }
  for (const tab of ['materials', 'styles', 'catalog']) {
    await page.getByTestId(`tab-${tab}`).click();
    await expect(page.getByTestId(`${tab}-panel`)).toBeVisible();
  }
  await page.getByTestId('catalog-search').fill('sofa');
  await expect(page.getByTestId('catalog-sofa.3seat')).toBeVisible();
  await expect(page.getByTestId('catalog-fridge')).toHaveCount(0);
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByTestId('theme-toggle').click();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('a new paint colour can be added and used', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null);
  await page.getByTestId('tab-materials').click();
  await page.getByTestId('new-paint').click();
  await page.getByTestId('finish-name').fill('Studio Blush');
  await page.getByTestId('finish-color').fill('#d8b4a6');
  await page.getByTestId('finish-save').click();
  await expect(page.getByTitle('Studio Blush')).toBeVisible();
});

test('on a phone the side panel is a sheet', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null);
  await page.waitForTimeout(700);
  await expect(page.getByTestId('catalog-panel')).toBeHidden();
  await page.screenshot({ path: 'test-results/phone-plan.png' });
  await page.getByTestId('tab-catalog').click();
  await expect(page.getByTestId('catalog-panel')).toBeVisible();
  await page.screenshot({ path: 'test-results/phone-catalog.png' });
  await page.getByTestId('catalog-armchair').click();
  await expect(page.getByTestId('catalog-panel')).toBeHidden(); // out of the way for placing
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.keyboard.press('Escape');
  await page.getByTestId('mode-walkthrough').click();
  await expect(page.getByTestId('loading-veil')).toHaveCSS('opacity', '0', { timeout: 30_000 });
  await page.screenshot({ path: 'test-results/phone-3d.png' });
});

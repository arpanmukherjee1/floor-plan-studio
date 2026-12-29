import { test, expect } from '@playwright/test';

test('app boots without console errors and shows the shell', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/?e2e=1');

  await expect(page.getByTestId('top-bar')).toBeVisible();
  await expect(page.getByTestId('viewport')).toBeVisible();

  // The debug bridge must be installed for later specs to assert on state.
  await expect.poll(() => page.evaluate(() => Boolean(window.__floorplan?.ready))).toBe(true);

  expect(errors, `console errors:\n${errors.join('\n')}`).toEqual([]);
});

import { test, expect } from '@playwright/test';
import { getState, waitBootstrapped } from './helpers';

test('units toggle switches metric ⇄ imperial app-wide', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);

  await expect(page.getByTestId('units-label')).toHaveText('m');
  expect((await getState(page)).units).toBe('metric');

  await page.getByTestId('units-toggle').click();
  await expect(page.getByTestId('units-label')).toHaveText('ft');
  expect((await getState(page)).units).toBe('imperial');

  await page.getByTestId('units-toggle').click();
  await expect(page.getByTestId('units-label')).toHaveText('m');
  expect((await getState(page)).units).toBe('metric');
});

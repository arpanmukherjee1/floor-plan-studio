import { test, expect } from '@playwright/test';
import { call, freshProject, waitBootstrapped } from './helpers';

// Captures visual artifacts (test-results/*.png) and lightly asserts the views render.
test('visual capture: 2D + 3D (realistic and flat)', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await page.getByTestId('open-sample-btn').click();
  await page.waitForTimeout(600);
  await expect(page.getByTestId('canvas-2d')).toBeVisible();
  await page.screenshot({ path: 'test-results/final-2d.png' });

  // light theme
  await page.getByTestId('theme-toggle').click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'test-results/final-2d-light.png' });
  await page.getByTestId('theme-toggle').click();

  await page.getByTestId('mode-walkthrough').click();
  await expect(page.getByTestId('scene-3d')).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/final-3d-realistic.png' });

  await page.getByTestId('quality-flat').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/final-3d-flat.png' });
});

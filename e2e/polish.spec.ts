import { test, expect, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

test('empty state offers the sample project', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await expect(page.getByTestId('empty-state')).toBeVisible();
  await page.getByTestId('open-sample-btn').click();

  expect((await getState(page)).walls).toBe(7);
  expect((await getState(page)).items).toBeGreaterThan(60);
  await expect.poll(async () => (await getState(page)).rooms).toBe(4); // auto-detected
  await expect(page.getByTestId('empty-state')).toHaveCount(0);

  // wiring and drains come planned, hidden until asked for
  await page.getByTestId('tab-services').click();
  await expect(page.getByTestId('circuit-list')).toBeVisible();
  await expect(page.getByTestId('system-drainage')).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('systems-all').click();
  await expect(page.getByTestId('system-power')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('system-drainage')).toHaveAttribute('aria-pressed', 'true');
});

test('keyboard shortcuts: tool switching and undo', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await page.keyboard.press('w');
  expect((await getState(page)).tool).toBe('wall');

  for (const [x, z] of [
    [0, 0],
    [2, 0],
    [2, 2],
  ]) {
    await clickWorld(page, x as number, z as number);
    await page.waitForTimeout(480);
  }
  await call(page, 'finishWall');
  expect((await getState(page)).walls).toBe(2);

  await page.keyboard.press('Control+z');
  expect((await getState(page)).walls).toBe(0);

  await page.keyboard.press('v');
  expect((await getState(page)).tool).toBe('select');
});

test('duplicate with Ctrl+D', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await page.getByTestId('catalog-sofa.3seat').click();
  await clickWorld(page, 0, 0);
  expect((await getState(page)).items).toBe(1);

  await page.keyboard.press('v');
  await clickWorld(page, 0, 0); // select the sofa
  expect((await getState(page)).selection).toBe(1);
  await page.keyboard.press('Control+d');
  expect((await getState(page)).items).toBe(2);
});

test('help overlay opens and closes', async ({ page }: { page: Page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await page.getByTestId('help-btn').click();
  await expect(page.getByTestId('help-overlay')).toBeVisible();
  await page.getByTestId('help-close').click();
  await expect(page.getByTestId('help-overlay')).toHaveCount(0);
});

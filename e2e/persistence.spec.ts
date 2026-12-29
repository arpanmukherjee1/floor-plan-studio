import { test, expect, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
function call(page: Page, name: string, ...args: unknown[]) {
  return page.evaluate(
    ([n, a]) => (window as any).__floorplan.call(n as string, ...(a as unknown[])),
    [name, args] as const,
  );
}
const getState = (page: Page) => call(page, 'getState') as Promise<any>;

async function waitBootstrapped(page: Page) {
  await expect
    .poll(async () => {
      try {
        return (await getState(page)).bootstrapped;
      } catch {
        return false;
      }
    })
    .toBe(true);
}

test('project state persists across reload via IndexedDB autosave', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);

  await call(page, 'reset');
  expect((await getState(page)).walls).toBe(0);

  await call(page, 'addWall', 0, 0, 4, 0);
  await call(page, 'addWall', 4, 0, 4, 3);
  expect((await getState(page)).walls).toBe(2);

  // autosave is debounced; wait until it reports saved
  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');

  await page.reload();
  await waitBootstrapped(page);
  expect((await getState(page)).walls).toBe(2);
});

test('undo/redo works through the debug bridge', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'reset');

  await call(page, 'addWall', 0, 0, 3, 0);
  expect((await getState(page)).walls).toBe(1);
  expect((await getState(page)).canUndo).toBe(true);

  await call(page, 'undo');
  expect((await getState(page)).walls).toBe(0);

  await call(page, 'redo');
  expect((await getState(page)).walls).toBe(1);
});

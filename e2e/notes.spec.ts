import { test, expect } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

test('pinned note placed in 2D shows in 3D and persists', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await call(page, 'setTool', 'note');
  await clickWorld(page, 0, 0);
  expect((await getState(page)).pinnedNotes).toBe(1);

  // visible as a marker in the 3D walkthrough
  await page.getByTestId('mode-walkthrough').click();
  await expect.poll(async () => page.locator('[data-testid^="note3d-"]').count()).toBeGreaterThan(0);

  // persists across reload
  await page.getByTestId('mode-design').click();
  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.reload();
  await waitBootstrapped(page);
  expect((await getState(page)).pinnedNotes).toBe(1);
});

test('project notes: text, checklist, toggle and persistence', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await page.getByTestId('notes-toggle').click();
  await expect(page.getByTestId('notes-panel')).toBeVisible();

  await page.getByTestId('add-note-btn').click();
  await page.getByTestId('add-checklist-btn').click();
  expect((await call(page, 'projectNotesInfo')) as unknown[]).toHaveLength(2);

  await page.getByTestId('checklist-add-input').fill('Buy paint');
  await page.getByTestId('checklist-add-input').press('Enter');
  await page.getByTestId('checklist-toggle').first().click();

  let info = (await call(page, 'projectNotesInfo')) as Array<{ type: string; items: { text: string; done: boolean }[] }>;
  const checklist = info.find((n) => n.type === 'checklist')!;
  expect(checklist.items).toHaveLength(1);
  expect(checklist.items[0]).toEqual({ text: 'Buy paint', done: true });

  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.reload();
  await waitBootstrapped(page);
  info = (await call(page, 'projectNotesInfo')) as Array<{ type: string; items: { text: string; done: boolean }[] }>;
  expect(info).toHaveLength(2);
  expect(info.find((n) => n.type === 'checklist')!.items[0].done).toBe(true);
});

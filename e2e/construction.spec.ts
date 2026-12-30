import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { call, clickWorld, getState, waitBootstrapped } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', 'home');
  await call(page, 'centerView');
});

const services = async (page: Page) => (await call(page, 'getProject')).building.floors[0].services;

test('plans the services, shows them and lets a point be moved, added and deleted', async ({ page }) => {
  await page.getByTestId('tab-services').click();
  await page.getByTestId('services-generate').click();
  await expect(page.getByTestId('circuit-list')).toBeVisible();
  await expect(page.getByTestId('pipe-list')).toBeVisible();
  const before = await services(page);
  expect(before.points.length).toBeGreaterThan(30);
  await page.screenshot({ path: 'shots/services-2d.png' });

  // drag a lamp in the middle of a room
  const lamp = before.points.find((p: { kind: string }) => p.kind === 'smokeAlarm');
  await clickWorld(page, lamp.position.x, lamp.position.z);
  await expect(page.getByTestId('point-label')).toBeVisible();
  const a = await call(page, 'worldToClient', lamp.position.x, lamp.position.z);
  const b = await call(page, 'worldToClient', lamp.position.x - 1, lamp.position.z + 0.5);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  const moved = (await services(page)).points.find((p: { id: string }) => p.id === lamp.id);
  expect(moved.position.x).toBeCloseTo(lamp.position.x - 1, 1);
  expect(moved.auto).toBeFalsy();
  // still selected, and kept when planning again
  await expect(page.getByTestId('point-label')).toBeVisible();
  await page.getByTestId('services-generate').click();
  expect((await services(page)).points.find((p: { id: string }) => p.id === lamp.id).position).toEqual(moved.position);

  await page.getByTestId('point-delete').click();
  expect((await services(page)).points.some((p: { id: string }) => p.id === lamp.id)).toBe(false);

  const count = (await services(page)).points.length;
  await page.getByTestId('add-kind').selectOption('dataSocket');
  await page.getByTestId('add-point').click();
  await expect.poll(async () => (await services(page)).points.length).toBe(count + 1);

  await page.getByTestId('building-code').selectOption('us');
  await expect(page.getByTestId('service-warnings')).toContainText('another country');
  await page.getByTestId('services-generate').click();
  await expect(page.getByTestId('circuit-list')).toContainText('AWG');
  await page.getByTestId('systems-all').click();
  await expect(page.getByTestId('system-power')).toHaveAttribute('aria-pressed', 'false');
});

test('exports a set of drawings with the chosen sheets', async ({ page }) => {
  await page.getByTestId('export-menu-btn').click();
  await page.getByTestId('export-drawings').click();
  await expect(page.getByTestId('drawing-set-dialog')).toBeVisible();
  await page.screenshot({ path: 'shots/drawing-dialog.png' });
  await page.getByTestId('set-details').uncheck();
  const download = page.waitForEvent('download');
  await page.getByTestId('set-export').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/construction-p1\.pdf$/);
  const text = fs.readFileSync((await file.path())!, 'latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  expect(text).toContain('E-310 Distribution diagram');
  expect(text).not.toContain('A-600');
  await expect(page.getByTestId('drawing-set-dialog')).toHaveCount(0);
});

test('keeps 3D running with the systems on and switches them all off', async ({ page }) => {
  await page.getByTestId('tab-services').click();
  await page.getByTestId('services-generate').click();
  await call(page, 'setMode', 'walkthrough');
  await expect(page.getByTestId('scene-3d')).toBeVisible({ timeout: 60_000 }); // first load of three.js
  await expect.poll(async () => (await getState(page)).mode).toBe('walkthrough');
  await page.getByTestId('systems-all').click();
  await expect(page.getByTestId('system-drainage')).toHaveAttribute('aria-pressed', 'false');
});

test('one button hides the services and brings back the same ones, on the plan and in 3D', async ({ page }) => {
  const toggle = page.getByTestId('services-toggle');
  const power = page.getByTestId('system-power');
  const drainage = page.getByTestId('system-drainage');
  await page.getByTestId('tab-services').click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(power).toHaveAttribute('aria-pressed', 'true');
  await drainage.click(); // off
  await toggle.click();
  await expect(power).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(power).toHaveAttribute('aria-pressed', 'true');
  await expect(drainage).toHaveAttribute('aria-pressed', 'false');

  await call(page, 'setMode', 'walkthrough');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(power).toHaveAttribute('aria-pressed', 'false');

  // another project starts with them hidden, and without any there is no button
  await toggle.click();
  await call(page, 'loadProject', 'home');
  await expect(power).toHaveAttribute('aria-pressed', 'false');
  await call(page, 'loadProject', null);
  await expect(toggle).toHaveCount(0);
});

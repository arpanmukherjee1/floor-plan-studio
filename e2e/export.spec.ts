import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

async function drawRoom(page: Page) {
  await call(page, 'setTool', 'wall');
  for (const [x, z] of [
    [-2, -1.5],
    [2, -1.5],
    [2, 1.5],
    [-2, 1.5],
    [-2, -1.5],
  ]) {
    await clickWorld(page, x, z);
    await page.waitForTimeout(480);
  }
  await call(page, 'finishWall');
}

async function exportVia(page: Page, testid: string) {
  await page.getByTestId('export-menu-btn').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId(testid).click()]);
  return download;
}

test('JSON export re-imports into a reset project with equal counts', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);
  await page.getByTestId('catalog-sofa.3seat').click();
  await clickWorld(page, 0, 0);
  expect((await getState(page)).walls).toBe(4);
  expect((await getState(page)).items).toBe(1);

  const download = await exportVia(page, 'export-json');
  const path = await download.path();

  await call(page, 'reset');
  expect((await getState(page)).walls).toBe(0);

  await page.getByTestId('import-input').setInputFiles(path);
  await expect.poll(async () => (await getState(page)).walls).toBe(4);
  expect((await getState(page)).items).toBe(1);
});

test('PDF export produces a valid PDF file', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);

  const download = await exportVia(page, 'export-pdf');
  const buf = fs.readFileSync(await download.path());
  expect(buf.length).toBeGreaterThan(1000);
  expect(buf.subarray(0, 4).toString('ascii')).toBe('%PDF');
});

test('GLB export produces a valid glTF binary', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await drawRoom(page);
  await page.getByTestId('catalog-dining.table').click();
  await clickWorld(page, 0, 0);

  const download = await exportVia(page, 'export-glb');
  const buf = fs.readFileSync(await download.path());
  expect(buf.length).toBeGreaterThan(500);
  expect(buf.subarray(0, 4).toString('ascii')).toBe('glTF');

  // same shell as the live view, one node per wall/room, textures kept as jpeg
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const names: string[] = gltf.nodes.map((n: { name?: string }) => n.name ?? '');
  expect(names.filter((n) => n.startsWith('wall '))).toHaveLength(4);
  expect(names.filter((n) => n.startsWith('room '))).toHaveLength(1);
  expect(gltf.images.every((i: { mimeType: string }) => i.mimeType === 'image/jpeg')).toBe(true);
});

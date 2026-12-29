import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import type { Floor, Opening, Project, Wall } from '../src/types/model';
import { call, getState, waitBootstrapped } from './helpers';

// Restyling the furnished show home, on the plan and in 3D.

type XY = [number, number];
type XYZ = [number, number, number];

const project = (page: Page): Promise<Project> => call(page, 'getProject');
const floor = async (page: Page, i = 0): Promise<Floor> => (await project(page)).building.floors[i];

async function openHome(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', 'home');
  await expect.poll(async () => (await getState(page)).rooms).toBe(4);
  await page.waitForTimeout(300); // the plan fits itself to the window
}

async function drag(page: Page, a: { x: number; y: number }, b: { x: number; y: number }) {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
}
const drag2D = async (page: Page, a: XY, b: XY) => drag(page, await call(page, 'worldToClient', ...a), await call(page, 'worldToClient', ...b));

async function enter3D(page: Page, from: XYZ, to: XYZ) {
  await call(page, 'setQuality', 'flat');
  await page.getByTestId('mode-walkthrough').click();
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 60_000 }).toBe(true);
  await expect(page.getByTestId('loading-veil')).toHaveCSS('opacity', '0', { timeout: 30_000 });
  await call(page, 'setCamera', from, to);
  await page.waitForTimeout(500);
}

function openingPoint(f: Floor, o: Opening): XY {
  const w = f.walls.find((x) => x.id === o.hostWallId) as Wall;
  const l = Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
  return [w.start.x + ((w.end.x - w.start.x) * o.offset) / l, w.start.y + ((w.end.y - w.start.y) * o.offset) / l];
}

test('plan: push a wall, slide a window, place a sofa', async ({ page }) => {
  await openHome(page);
  const before = await floor(page);

  await drag2D(page, [7.6, 2.6], [7, 2.6]);
  let now = await floor(page);
  expect(now.walls[4].start.x).toBeCloseTo(7);
  expect(now.walls[5].start.x).toBeCloseTo(7); // the partition behind it follows
  expect(now.rooms.map((r) => r.name)).toEqual(before.rooms.map((r) => r.name));
  await page.keyboard.press('Control+z'); // the whole drag is one step
  expect((await floor(page)).walls).toEqual(before.walls);

  const north = before.walls.find((w) => w.start.y === 0 && w.end.y === 0) as Wall;
  const win = before.openings.find((o) => o.kind === 'window' && o.hostWallId === north.id) as Opening;
  const [x, y] = openingPoint(before, win);
  await drag2D(page, [x, y], [x + 0.35, y]);
  now = await floor(page);
  expect(openingPoint(now, now.openings.find((o) => o.id === win.id) as Opening)[0]).toBeCloseTo(x + 0.35, 1);

  await page.getByTestId('tab-catalog').click(); // the panel shows the window now
  await page.getByTestId('catalog-sofa.3seat').click();
  const spot = await call(page, 'worldToClient', 5.3, 5.4);
  await page.mouse.click(spot.x, spot.y);
  expect((await getState(page)).tool).toBe('select'); // placed, selected, ready to adjust
  expect((await getState(page)).selection).toBe(1);
  expect((await floor(page)).items).toHaveLength(before.items.length + 1);
});

test('a new storey repeats the outer walls, and undo takes it back', async ({ page }) => {
  await openHome(page);
  await page.getByTestId('storey-menu').click();
  await page.getByTestId('add-floor-btn').click();
  await expect.poll(async () => (await project(page)).building.floors.length).toBe(2);
  const upper = await floor(page, 1);
  expect(upper.walls).toHaveLength(4);
  expect(upper.openings.length).toBeGreaterThan(3);
  await expect.poll(async () => (await floor(page, 1)).rooms.length).toBe(1);

  await page.keyboard.press('Escape');
  for (let i = 0; i < 4 && (await project(page)).building.floors.length > 1; i++) await page.keyboard.press('Control+z');
  expect((await project(page)).building.floors).toHaveLength(1);
  expect((await getState(page)).walls).toBe(7); // back on a storey that exists
});

test('3D: paint one room\'s stretch of a wall that passes three rooms', async ({ page }) => {
  await openHome(page);
  await enter3D(page, [11, 7, 2.2], [7.6, 1.2, 2.2]);
  const p = await call(page, 'worldToClient3D', 7.675, 2.2, 3);
  await page.mouse.click(p.x, p.y);
  await expect(page.getByTestId('properties-panel')).toContainText('Bedroom');
  const fields = page.locator('[data-testid^="prop-material-"]');
  await expect(fields).toHaveCount(4); // living room, bedroom, bathroom, study
  await page.getByTestId('properties-panel').locator('div.min-h-9', { hasText: 'Bedroom' }).getByRole('button').click();
  await page.getByTestId('pick-mat.paint.navy').click();
  const wall = (await floor(page)).walls[4];
  const painted = (wall.stretches ?? []).filter((s) => s.materialId === 'mat.paint.navy');
  expect(painted).toHaveLength(1);
  expect(painted[0].to - painted[0].from).toBeLessThan(4.5);
});

test('3D: slide a window along its wall', async ({ page }) => {
  await openHome(page);
  await enter3D(page, [5.9, 1.7, -3], [5.9, 1.5, 0]); // low enough that the wall isn't cut away
  const before = await floor(page);
  const win = before.openings.find((o) => o.kind === 'window' && openingPoint(before, o)[1] === 0) as Opening;
  const [x] = openingPoint(before, win);
  const at = (px: number): Promise<{ x: number; y: number }> => call(page, 'worldToClient3D', px - 0.3, win.sillHeight + win.height / 2, -0.1);
  const a = await at(x);
  await page.mouse.click(a.x, a.y);
  expect((await getState(page)).selection).toBe(1);
  await drag(page, a, await at(x - 0.4));
  const now = await floor(page);
  expect(openingPoint(now, now.openings.find((o) => o.id === win.id) as Opening)[0]).toBeLessThan(x - 0.2);
  await page.keyboard.press('Control+z');
  expect((await floor(page)).openings).toEqual(before.openings);
});

test('viewpoints are saved with the project', async ({ page }) => {
  await openHome(page);
  await enter3D(page, [4, 1.6, 6], [2, 1.2, 2]);
  await page.getByTestId('lighting-open').click();
  await page.getByTestId('view-save').click();
  expect((await project(page)).viewpoints).toHaveLength(1);
  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.reload();
  await waitBootstrapped(page);
  expect((await project(page)).viewpoints).toHaveLength(1);
});

test('GLB contains garden, roof and custom objects', async ({ page }) => {
  test.setTimeout(180_000);
  await openHome(page);
  const p = await project(page);
  const box = { id: 'part1', name: 'My custom block', shape: 'box', size: { x: 0.5, y: 0.5, z: 0.5 }, position: { x: 0, y: 0.25, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, materialId: 'mat.wood.oak', bevel: 0.01, subdivision: 0, taper: 0, twist: 0, bend: 0 };
  const id = p.customObjects[0]?.id ?? 'custom1';
  if (!p.customObjects.length) p.customObjects.push({ id, name: 'Block', parts: [box] } as unknown as Project['customObjects'][number]);
  const name = p.customObjects[0].name;
  p.building.floors[0].items.push({ id: 'placed', source: { kind: 'custom', customObjectId: id }, transform: { position: { x: 3, y: 0, z: 5 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } });
  await call(page, 'loadProject', p);

  await page.getByTestId('export-menu-btn').click();
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 150_000 }), page.getByTestId('export-glb').click()]);
  const buf = fs.readFileSync(await download.path());
  const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
  const names: string[] = gltf.nodes.map((n: { name?: string }) => n.name ?? '');
  for (const n of ['Garden', 'Roof', 'Ground', 'Base', name]) expect(names.some((x) => x === n || x.startsWith(`${n.replace(/ /g, '_')}`) || x.startsWith(n)), n).toBe(true);
  expect(gltf.extensionsUsed ?? []).not.toContain('EXT_mesh_gpu_instancing');
  expect(buf.length).toBeLessThan(200e6);
});

test('the project left behind by "New project" can be opened again', async ({ page }) => {
  await openHome(page);
  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.getByTestId('export-menu-btn').click();
  await page.getByTestId('new-project').click();
  expect((await getState(page)).walls).toBe(0);
  await page.getByTestId('export-menu-btn').click();
  await page.getByTestId('recent-0').click();
  await expect.poll(async () => (await getState(page)).walls).toBe(7);
});

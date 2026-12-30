import { expect, test, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, waitBootstrapped } from './helpers';

const project = (page: Page) => call(page, 'getProject');

async function open(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
}

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await call(page, 'worldToClient', ...from);
  const b = await call(page, 'worldToClient', ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}

test('makes a warehouse of a given size, edits a column on the plan', async ({ page }) => {
  await open(page);
  await page.getByTestId('start-template-btn').click();
  await page.getByTestId('template-warehouse').click();
  await expect(page.getByTestId('template-preview')).toBeVisible();
  await page.getByTestId('template-field-length').fill('48');
  await page.getByTestId('template-field-length').press('Enter');
  await page.getByTestId('template-create').click();
  await expect(page.getByTestId('template-dialog')).toBeHidden();

  let p = await project(page);
  const [floor] = p.building.floors;
  const xs = floor.walls.flatMap((w: { start: { x: number } }) => w.start.x);
  expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(48, 0);
  expect(p.site.markings.length).toBeGreaterThan(10);

  type Member = { id: string; kind: string; from: { x: number; z: number }; to: { y: number } };
  const columns = (await project(page)).building.floors[0].structure.filter((m: Member) => m.kind === 'column') as Member[];
  // one that stands free of the walls, away from racks
  const column = columns.find((m) => !floor.items.some((i: { transform: { position: { x: number; z: number } } }) => Math.hypot(i.transform.position.x - m.from.x, i.transform.position.z - m.from.z) < 1.5) && Math.abs(m.from.x) < 22) ?? columns[0];
  await clickWorld(page, column.from.x, column.from.z);
  await expect(page.getByTestId('member-shape')).toBeVisible();
  await page.getByTestId('member-height').fill('5');
  await page.getByTestId('member-height').press('Enter');
  await drag(page, [column.from.x, column.from.z], [column.from.x + 1, column.from.z]);
  p = await project(page);
  const moved = p.building.floors[0].structure.find((m: Member) => m.id === column.id);
  expect(moved.from.x).toBeCloseTo(column.from.x + 1, 0);
  expect(moved.to.y).toBeCloseTo(5);

  await page.keyboard.press('Delete');
  expect((await project(page)).building.floors[0].structure.some((m: Member) => m.id === column.id)).toBe(false);
  await call(page, 'undo');
  expect((await project(page)).building.floors[0].structure.some((m: Member) => m.id === column.id)).toBe(true);
});

test('adds a court beside a drawing in one undo step and repaints it', async ({ page }) => {
  await open(page);
  await call(page, 'addWall', -3, -2, 3, -2);
  await page.getByTestId('export-menu-btn').click();
  await page.getByTestId('new-from-template').click();
  await page.getByTestId('template-tennis').click();
  await page.getByTestId('template-add').click();
  await page.getByTestId('template-turn').selectOption('90');
  await page.getByTestId('template-create').click();

  let p = await project(page);
  expect(p.building.floors[0].walls).toHaveLength(1);
  const count = p.site.markings.length;
  expect(count).toBeGreaterThan(5);
  const line = p.site.markings.find((m: { closed: boolean }) => m.closed);
  expect(Math.min(...line.points.map((q: { x: number }) => q.x))).toBeGreaterThan(3);

  // any line of the court stands for all of them; a double click picks just one
  const [a, b] = line.points;
  const spot: [number, number] = [a.x + (b.x - a.x) * 0.2, a.y + (b.y - a.y) * 0.2];
  await clickWorld(page, ...spot);
  await page.getByTestId('marking-width').fill('0.1');
  await page.getByTestId('marking-width').press('Enter');
  p = await project(page);
  expect(p.site.markings.every((m: { width: number }) => m.width === 0.1)).toBe(true);

  await call(page, 'undo');
  await call(page, 'undo');
  p = await project(page);
  expect(p.site.markings ?? []).toHaveLength(0);
  expect(p.site.zones).toHaveLength(0);
  expect(p.building.floors[0].walls).toHaveLength(1);
});

test('a football pitch opens in 3D and is walked across faster than a room', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await page.getByTestId('start-template-btn').click();
  await page.getByTestId('template-football').click();
  await page.getByTestId('template-create').click();
  await page.getByTestId('mode-walkthrough').click();
  await expect(page.getByTestId('scene-3d')).toBeVisible();
  await page.getByTestId('cam-fp').click();
  await expect.poll(async () => (await call(page, 'cameraPos')).initialized, { timeout: 60_000 }).toBe(true);
  await page.waitForFunction(() => (window as never as { __floorplan: { call: (n: string) => boolean } }).__floorplan.call('sceneReady'), null, { timeout: 90_000 });
  const before = await call(page, 'cameraPos');
  expect(Math.abs(before.x)).toBeLessThan(2); // on the halfway line
  await page.keyboard.down('w');
  await expect.poll(async () => before.z - (await call(page, 'cameraPos')).z, { timeout: 15_000 }).toBeGreaterThan(8);
  await page.keyboard.up('w');
  expect(errors).toEqual([]);
});

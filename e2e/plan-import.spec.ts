import { test, expect, type Page } from '@playwright/test';
import { photograph, rasterPlan } from '../src/planImport/testing/damage';
import { toPng } from '../src/planImport/testing/png';
import { pdfPlan } from '../src/planImport/testing/testPdf';
import { APARTMENT, FLAT, L_HOUSE } from '../src/planImport/testing/testPlans';
import type { Project } from '../src/types/model';
import { call, freshProject, getState, waitBootstrapped } from './helpers';

/** Floor plan files made by code -> import screens -> editable plan. Accuracy itself is measured in src/planImport/accuracy.test.ts. */

const shot = async (page: Page, name: string) => {
  if (!process.env.IMPORT_SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.IMPORT_SHOTS}/${name}.png` });
};
const pdf = (name: string, bytes: Uint8Array) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) });
const png = (name: string, picture: Parameters<typeof toPng>[0]) => ({ name, mimeType: 'image/png', buffer: toPng(picture) });
const project = (page: Page) => call(page, 'getProject') as Promise<Project>;
const width = (p: Project, floor = 0) => {
  const xs = p.building.floors[floor].walls.flatMap((w) => [w.start.x, w.end.x]);
  return Math.max(...xs) - Math.min(...xs);
};

async function openImport(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await page.getByTestId('start-import-btn').click();
  await expect(page.getByTestId('import-choose')).toBeVisible();
}

test.setTimeout(90_000);

test('a vector PDF becomes a plan in metres, as one undo step', async ({ page }) => {
  await openImport(page);
  await shot(page, 'choose');
  await page.getByTestId('import-file').setInputFiles(pdf('flat.pdf', pdfPlan([FLAT], 'hollow')));
  await expect(page.getByTestId('import-summary')).toContainText('3 rooms', { timeout: 40_000 });
  await expect(page.getByTestId('import-scale')).toHaveAttribute('data-trusted', 'true');
  await expect(page.getByTestId('claude-hint')).toBeVisible();
  await expect(page.getByTestId('import-room').first()).toHaveValue('Living room');
  await shot(page, 'check');

  // delete a wall, take it back, rename a room
  await page.getByTestId('draft-wall').nth(4).click();
  await shot(page, 'selected');
  const walls = await page.getByTestId('draft-wall').count();
  await page.getByTestId('draft-delete').click();
  await expect(page.getByTestId('draft-wall')).toHaveCount(walls - 1);
  await page.getByTestId('import-undo').click();
  await expect(page.getByTestId('draft-wall')).toHaveCount(walls);
  await page.getByTestId('import-room').first().fill('Studio');
  await page.getByTestId('import-room').first().press('Enter');

  await page.getByTestId('import-furnish').check();
  await page.getByTestId('import-create').click();
  await expect(page.getByTestId('plan-import-screen')).toBeHidden();
  await expect.poll(async () => (await getState(page)).rooms).toBe(3);
  const made = await project(page);
  expect(width(made)).toBeCloseTo(9, 1);
  expect(made.building.floors[0].rooms.map((r) => r.name)).toContain('Studio');
  expect(made.building.floors[0].items.length).toBeGreaterThan(8);
  await shot(page, 'created');
  await call(page, 'undo');
  expect((await getState(page)).walls).toBe(0);
});

test('several pages become storeys', async ({ page }) => {
  await openImport(page);
  await page.getByTestId('import-file').setInputFiles(pdf('house.pdf', pdfPlan([FLAT, L_HOUSE, APARTMENT], 'solid')));
  await expect(page.getByTestId('import-page')).toHaveCount(3, { timeout: 30_000 });
  await page.getByTestId('import-page').nth(0).click();
  await page.getByTestId('import-page').nth(2).click();
  await expect(page.getByTestId('import-page').locator('img')).toHaveCount(3);
  await shot(page, 'pages');
  await page.getByTestId('import-read-pages').click();
  await expect(page.getByTestId('import-sheet')).toBeVisible({ timeout: 40_000 });
  await page.getByTestId('import-sheet').selectOption('1');
  await expect(page.getByTestId('import-summary')).toContainText('7 rooms');
  await shot(page, 'apartment');
  const before = (await project(page)).building.floors.length;
  await page.getByTestId('import-create').click();
  await expect.poll(async () => (await project(page)).building.floors.length).toBe(before + 1);
  const made = await project(page);
  expect(made.building.floors.at(-1)!.rooms).toHaveLength(7);
});

test('a tilted photo: the length typed in sets the size, and a reload keeps the work', async ({ page }) => {
  await openImport(page);
  await page.getByTestId('import-file').setInputFiles(png('photo.png', photograph(rasterPlan(FLAT, 'solid', 90, 2.5), { degrees: 3 })));
  await expect(page.getByTestId('import-summary')).toContainText('3 rooms', { timeout: 40_000 });
  await expect(page.getByTestId('import-scale')).toHaveAttribute('data-trusted', 'false');
  await shot(page, 'photo');

  // the plan is 9 m wide; say 18
  const box = async (i: number) => (await page.getByTestId('draft-wall').nth(i).boundingBox())!;
  const all = await Promise.all(Array.from({ length: await page.getByTestId('draft-wall').count() }, (_, i) => box(i)));
  const top = all.reduce((a, b) => (b.width > a.width + 2 ? b : a));
  await page.getByTestId('import-ruler').click();
  await page.mouse.move(top.x + top.height / 2, top.y + top.height / 2);
  await page.mouse.down();
  await page.mouse.move(top.x + top.width / 2, top.y + top.height / 2, { steps: 4 });
  await page.mouse.move(top.x + top.width - top.height / 2, top.y + top.height / 2, { steps: 4 });
  await page.mouse.up();
  await page.getByTestId('measure-input').fill('18 m');
  await shot(page, 'ruler');
  await page.getByTestId('measure-apply').click();
  await expect(page.getByTestId('import-scale')).toHaveAttribute('data-trusted', 'true');
  const title = await page.getByTestId('import-scale').locator('h2').textContent();

  await page.waitForTimeout(900); // saved a moment after the last change
  await page.reload();
  await expect(page.getByTestId('import-summary')).toContainText('3 rooms', { timeout: 20_000 });
  await expect(page.getByTestId('import-scale').locator('h2')).toHaveText(title!);
  await page.getByTestId('import-create').click();
  await expect.poll(async () => (await getState(page)).rooms).toBe(3);
  expect(Math.abs(width(await project(page)) - 18)).toBeLessThan(0.5);

  // finished: nothing is left to resume
  await page.getByTestId('export-menu-btn').click();
  await page.getByTestId('import-plan').click();
  await expect(page.getByTestId('import-choose')).toBeVisible();
});

test('useless files are explained, and walls can be drawn by hand', async ({ page }) => {
  await openImport(page);
  await page.getByTestId('import-file').setInputFiles({ name: 'plan.dwg', mimeType: 'application/octet-stream', buffer: Buffer.from('AC1032 drawing') });
  await expect(page.getByTestId('import-error')).toContainText(/PDF/);
  await shot(page, 'error');
  await page.getByTestId('import-file').setInputFiles(png('empty.png', { width: 900, height: 700, data: new Uint8Array(630_000).fill(240) }));
  await expect(page.getByTestId('import-empty')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('import-create')).toBeDisabled();
  const area = (await page.getByTestId('import-check').boundingBox())!;
  const [x, y] = [area.x + 300, area.y + 250];
  for (const [a, b, c, d] of [[x, y, x + 300, y], [x + 300, y, x + 300, y + 220], [x + 300, y + 220, x, y + 220], [x, y + 220, x, y]]) {
    await page.mouse.move(a, b);
    await page.mouse.down();
    await page.mouse.move((a + c) / 2, (b + d) / 2, { steps: 3 });
    await page.mouse.move(c, d, { steps: 3 });
    await page.mouse.up();
  }
  await expect(page.getByTestId('import-summary')).toContainText('1 room');
  await shot(page, 'by-hand');
  await expect(page.getByTestId('import-create')).toBeEnabled();
});

test('Claude adds what the lines do not say', async ({ page }) => {
  // answered here, nothing leaves the machine
  let asked: { messages: { content: { type: string }[] }[] } | null = null;
  const reading = { rooms: [{ name: 'Atelier', x: 420, y: 520 }], dimensions: [], openings: [], walls: [], furniture: [{ id: 'sofa.3seat', x: 330, y: 560, width: 140, depth: 60, back: 'down' }] };
  await page.route(/\/v1\/messages/, async (route) => {
    asked = route.request().postDataJSON();
    const events = [
      { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(reading) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 10 } },
      { type: 'message_stop' },
    ];
    await route.fulfill({ headers: { 'content-type': 'text/event-stream', 'access-control-allow-origin': '*' }, body: events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('') });
  });
  await page.addInitScript(() => sessionStorage.setItem('floorplan-claude-key', 'not-a-real-key'));
  await openImport(page);
  await page.getByTestId('import-file').setInputFiles(png('flat.png', rasterPlan(FLAT, 'hollow', 60)));
  await page.getByTestId('import-improve').click({ timeout: 40_000 });
  await expect(page.getByTestId('import-improved')).toContainText('1 room name', { timeout: 20_000 });
  expect(asked!.messages[0].content.map((c) => c.type)).toEqual(['image', 'text']);
  await expect(page.getByTestId('import-room').first()).toHaveValue('Atelier');
  await shot(page, 'improved');
  await page.getByTestId('import-undo').click();
  await expect(page.getByTestId('import-room').first()).toHaveValue('');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('the whole flow fits', async ({ page }) => {
    await openImport(page);
    await expect(page.getByTestId('import-camera')).toBeVisible();
    await shot(page, 'phone-choose');
    await page.getByTestId('import-file').setInputFiles(png('photo.png', photograph(rasterPlan(L_HOUSE, 'solid', 90, 2.5), { degrees: -4 })));
    await expect(page.getByTestId('import-summary')).toContainText('4 rooms', { timeout: 40_000 });
    await shot(page, 'phone-check');
    await page.getByTestId('draft-wall').nth(6).tap({ force: true });
    await shot(page, 'phone-selected');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByTestId('import-create').tap();
    await expect.poll(async () => (await getState(page)).rooms).toBe(4);
    await shot(page, 'phone-created');
  });
});

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */

async function openStudio(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);
  await call(page, 'setMode', 'objects');
  await expect(page.getByTestId('studio-library')).toBeVisible({ timeout: 30_000 });
}
const object = (page: Page) => call(page, 'studioObject');
const setRange = (page: Page, testid: string, value: number) =>
  page.getByTestId(testid).evaluate((el, v) => {
    const input = el as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(v));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);

/** A small checkerboard PNG, made in the page. */
async function checker(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 16; i++) {
      g.fillStyle = (i + (i >> 2)) % 2 ? '#c0392b' : '#f4ead5';
      g.fillRect((i % 4) * 16, (i >> 2) * 16, 16, 16);
    }
    return c.toDataURL('image/png').split(',')[1];
  });
  return Buffer.from(b64, 'base64');
}

test('build an object with a subdivided part and an uploaded texture, place it, reload', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-blank').click();
  await page.getByTestId('add-box').click();
  await setRange(page, 'part-subdivision', 2);
  await setRange(page, 'part-bevel', 0.04);
  await page.getByTestId('part-size-y').fill('20');
  await page.getByTestId('part-size-y').press('Enter');
  expect((await object(page)).parts[0]).toMatchObject({ shape: 'box', subdivision: 2, size: { y: 0.2 } });

  await page.getByTestId('material-new').click();
  await page.getByTestId('upload-map').setInputFiles({ name: 'check.png', mimeType: 'image/png', buffer: await checker(page) });
  await setRange(page, 'material-tile', 0.2);
  const materialId = (await object(page)).parts[0].materialId;
  await expect
    .poll(async () => ((await call(page, 'getProject')) as any).materials.find((m: any) => m.id === materialId)?.pbr)
    .toMatchObject({ map: { kind: 'uploaded' }, tileSize: 0.2 });

  await page.getByTestId('object-name').fill('Checked block');
  await page.getByTestId('object-name').press('Enter');
  await page.getByTestId('object-place-now').click();
  await expect.poll(async () => (await getState(page)).mode).toBe('design');
  await call(page, 'centerView');
  await clickWorld(page, 0, 0);
  await expect.poll(async () => (await getState(page)).items).toBe(1);
  expect((await call(page, 'firstItem')).source).toBe('custom');

  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.waitForTimeout(700); // the autosave debounce after the last edit
  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.reload();
  await waitBootstrapped(page);
  const p = (await call(page, 'getProject')) as any;
  expect(p.building.floors[0].items).toHaveLength(1);
  expect(p.customObjects[0]).toMatchObject({ name: 'Checked block', parts: [{ subdivision: 2 }] });
  expect(p.customObjects[0].thumbnail).toMatch(/^data:image/);
  expect(p.materials.find((m: any) => m.id === materialId).pbr.map.kind).toBe('uploaded');

  // open it again: the uploaded picture still loads
  await call(page, 'setMode', 'objects');
  await page.getByTestId('object-open').click();
  await page.getByTestId('part-row').click();
  await page.getByTestId('material-edit').click();
  await expect(page.getByTestId('material-editor').locator('img[src^="blob:"]')).toBeVisible();
});

test('mesh editing, layout tools and undo', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('studio-blank').click();
  await page.getByTestId('add-box').click();
  await page.getByTestId('edit-mesh').click();
  await page.getByTestId('cage-mode-face').click();

  // pick the face in the middle of the view, then pull it out
  const view = (await page.getByTestId('studio-viewport').boundingBox())!;
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
  await expect(page.getByTestId('cage-count')).toHaveText('1 selected');
  await page.getByTestId('cage-extrude').click();
  await page.getByTestId('cage-inset').click();
  expect((await object(page)).parts[0].mesh.faces).toHaveLength(6 + 4 + 4);
  await setRange(page, 'cage-subdivision', 2);
  await call(page, 'undo');
  await call(page, 'undo');
  expect((await object(page)).parts[0].mesh.faces).toHaveLength(10);
  await page.getByTestId('cage-done').click();

  await page.getByTestId('part-position-x').fill('50');
  await page.getByTestId('part-position-x').press('Enter');
  await page.getByTestId('mirror-x').click();
  let o = await object(page);
  expect(o.parts.map((p: any) => Math.round(p.position.x * 100))).toEqual([50, -50]);

  await page.getByTestId('array-open').click();
  await page.getByTestId('array-count').fill('4');
  await page.getByTestId('array-count').press('Enter');
  await page.getByTestId('array-apply').click();
  expect((await object(page)).parts).toHaveLength(5);
  await page.getByTestId('part-delete').click();
  expect((await object(page)).parts).toHaveLength(2);

  // outline editing
  await page.getByTestId('part-add').click();
  await page.getByTestId('add-lathe').click();
  await page.getByTestId('edit-profile').click();
  o = await object(page);
  const before = o.parts[2].profile;
  const point = (await page.getByTestId('profile-point').nth(2).boundingBox())!;
  await page.mouse.move(point.x + 5, point.y + 5);
  await page.mouse.down();
  await page.mouse.move(point.x - 30, point.y + 5, { steps: 4 });
  await page.mouse.up();
  expect((await object(page)).parts[2].profile).not.toEqual(before);
  await call(page, 'undo');
  expect((await object(page)).parts[2].profile).toEqual(before);
});

test('templates export to JSON and GLB and come back in', async ({ page }) => {
  await openStudio(page);
  await page.getByTestId('template-lamp').click();
  const parts = (await object(page)).parts.length;
  expect(parts).toBeGreaterThan(5);

  await page.getByTestId('object-export').click();
  const [json] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-object-json').click()]);
  const [glb] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-object-glb').click()]);
  expect(glb.suggestedFilename()).toBe('table-lamp.glb');

  await page.getByTestId('studio-back').click();
  await page.getByTestId('studio-import-input').setInputFiles({ name: 'lamp.json', mimeType: 'application/json', buffer: readFileSync(await json.path()) });
  await expect.poll(async () => (await object(page))?.parts.length).toBe(parts);
  expect(((await call(page, 'getProject')) as any).customObjects).toHaveLength(2);

  await page.getByTestId('studio-back').click();
  const cube = Buffer.from((await call(page, 'makeCubeGlbBase64')) as string, 'base64');
  await page.getByTestId('studio-import-input').setInputFiles({ name: 'cube.glb', mimeType: 'model/gltf-binary', buffer: cube });
  await expect.poll(async () => (await object(page))?.parts[0].mesh?.faces.length).toBe(12);
});

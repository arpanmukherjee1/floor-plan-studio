import { test, expect } from '@playwright/test';
import { call, clickWorld, freshProject, getState, waitBootstrapped } from './helpers';

test('upload a GLB, place it, and it persists across reload', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  // generate a real cube GLB in-page, then feed it to the file input
  const b64 = (await call(page, 'makeCubeGlbBase64')) as string;
  await page.getByTestId('upload-input').setInputFiles({
    name: 'cube.glb',
    mimeType: 'model/gltf-binary',
    buffer: Buffer.from(b64, 'base64'),
  });
  await expect.poll(async () => (await getState(page)).uploadedAssets).toBe(1);

  // place it
  await page.locator('[data-testid^="asset-"]').first().click();
  await clickWorld(page, 0, 0);
  await expect.poll(async () => (await getState(page)).items).toBe(1);

  await expect.poll(async () => (await getState(page)).saveStatus).toBe('saved');
  await page.reload();
  await waitBootstrapped(page);
  const st = await getState(page);
  expect(st.uploadedAssets).toBe(1);
  expect(st.items).toBe(1);
});

test('editing a parametric size and material round-trips', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await freshProject(page);

  await page.getByTestId('catalog-sofa.3seat').click();
  await clickWorld(page, 0, 0);
  await call(page, 'setTool', 'select');
  await clickWorld(page, 0, 0); // select the sofa

  await expect(page.getByTestId('properties-panel')).toBeVisible();
  await page.getByTestId('prop-param-width').fill('2.5');
  await page.getByTestId('prop-param-width').blur();
  await page.getByTestId('prop-material').click();
  await page.getByTestId('pick-mat.paint.navy').click();

  const d = (await call(page, 'firstItem')) as { params: { width: number }; material: string };
  expect(d.params.width).toBeCloseTo(2.5, 2);
  expect(d.material).toBe('mat.paint.navy');
});

import { test, expect, type Page } from '@playwright/test';
import { call, waitBootstrapped } from './helpers';

// Playwright's default headless shell has no WebGPU on Windows, the full browser does.
test.use({ channel: 'chromium', viewport: { width: 640, height: 400 } });
test.setTimeout(420_000); // the graphics card may be busy with other tests

async function openSample(page: Page) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null); // the sample
  await call(page, 'setMode', 'walkthrough');
  await expect.poll(() => call(page, 'cameraReady'), { timeout: 120_000 }).toBe(true);
  await call(page, 'setCamera', [1, 1.6, 1], [4, 1.1, 5.5]);
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 180_000 }).toBe(true);
}

const canTrace = (page: Page) => page.evaluate(async () => !!(await (navigator as never as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter().catch(() => null)));
const stage = (page: Page) => page.getByTestId('photo-stage');

/** Share of pixels in the saved picture that are neither black nor white, and its size. */
const measure = (page: Page, png: string) =>
  page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const g = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
    g.drawImage(image, 0, 0);
    const { data: px } = g.getImageData(0, 0, image.width, image.height);
    let toned = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i + 1] > 12 && px[i + 1] < 250) toned++;
    return { width: image.width, height: image.height, toned: (toned * 4) / px.length };
  }, png);

test('a photo renders to the end and saves; after leaving and editing it renders again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && m.text().includes('[photo]') && errors.push(m.text()));
  await openSample(page);
  test.skip(!(await canTrace(page)), 'no WebGPU on this machine');

  await page.getByTestId('photo-open').click();
  await expect(stage(page)).toHaveText('Finished', { timeout: 300_000 }); // default quality
  const saving = page.waitForEvent('download');
  await page.getByTestId('photo-save').click();
  const download = await saving;
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  const chunks: Buffer[] = [];
  for await (const c of await download.createReadStream()) chunks.push(c as Buffer);
  const picture = await measure(page, Buffer.concat(chunks).toString('base64'));
  expect(picture.width).toBeGreaterThan(300);
  expect(picture.toned).toBeGreaterThan(0.5);

  await page.getByTestId('photo-close').click();
  await expect(page.getByTestId('photo-view')).toHaveCount(0);
  await call(page, 'toggleRoof');
  await page.getByTestId('photo-open').click();
  await expect(stage(page)).toHaveText('Finished', { timeout: 300_000 });
  expect(errors).toEqual([]);
});

test('without WebGPU the panel says so', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined }));
  await openSample(page);
  await page.getByTestId('photo-open').click();
  await expect(page.getByTestId('photo-problem')).toContainText('needs WebGPU');
  await page.getByTestId('photo-close').click();
  await expect(page.getByTestId('photo-open')).toBeVisible();
});

test('a scene over the buffer limit is reported', async ({ page }) => {
  await page.addInitScript(() => {
    const limits = (window as never as { GPUSupportedLimits?: { prototype: object } }).GPUSupportedLimits;
    if (limits) Object.defineProperty(limits.prototype, 'maxStorageBufferBindingSize', { get: () => 1000 });
  });
  await openSample(page);
  test.skip(!(await canTrace(page)), 'no WebGPU on this machine');
  await page.getByTestId('photo-open').click();
  await expect(page.getByTestId('photo-problem')).toContainText('too detailed', { timeout: 240_000 });
});

test('a lost graphics card is reported', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as never as { GPUDevice?: { prototype: object }; loseCard: () => void };
    const lost = new Promise((resolve) => (w.loseCard = () => resolve({ reason: 'unknown', message: 'test' })));
    if (w.GPUDevice) Object.defineProperty(w.GPUDevice.prototype, 'lost', { get: () => lost });
  });
  await openSample(page);
  test.skip(!(await canTrace(page)), 'no WebGPU on this machine');
  await page.getByTestId('photo-open').click();
  await expect(stage(page)).toHaveText('Rendering', { timeout: 240_000 });
  await page.evaluate(() => (window as never as { loseCard: () => void }).loseCard());
  await expect(page.getByTestId('photo-problem')).toContainText('stopped responding');
});

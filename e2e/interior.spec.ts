import { test, expect, type Page } from '@playwright/test';
import { call, waitBootstrapped } from './helpers';

/** Colour of one pixel of the page, 0..255. */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = (await page.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString('base64');
  return page.evaluate(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const context = new OffscreenCanvas(1, 1).getContext('2d')!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
  }, png);
}

test('a mirror shows the room from the right angle', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  // The hall of the show home with nothing in it but a mirror (glass at x = 7.51) and a red column.
  await page.evaluate(() => {
    const { call } = (window as any).__floorplan; // eslint-disable-line @typescript-eslint/no-explicit-any
    call('loadProject', 'home');
    const project = structuredClone(call('getProject'));
    const item = (id: string, x: number, z: number, more: object) => ({
      id, source: { kind: 'catalog', catalogItemId: id }, transform: { position: { x, y: 0, z }, rotationY: Math.PI / 2, scale: { x: 1, y: 1, z: 1 } }, ...more,
    });
    project.building.floors[0].items = [
      item('mirror.round', 7.52, 6.12, { params: { width: 1.2 } }),
      item('column', 5.5, 6.7, { materialOverrides: { body: 'mat.paint.terracotta' } }),
    ];
    call('loadProject', project);
    call('setMode', 'walkthrough');
    call('setCameraMode', 'firstPerson');
  });
  await expect.poll(() => call(page, 'cameraReady')).toBe(true);
  // Look at the column's mirror image, as far behind the glass as the column is in front of it.
  await call(page, 'setCamera', [5, 1.8, 5.4], [9.52, 1.8, 6.7]);
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 120_000 }).toBe(true);
  await page.waitForTimeout(1200);

  const view = (await page.getByTestId('scene-3d').boundingBox())!;
  const [x, y] = [view.x + view.width / 2, view.y + view.height / 2];
  const redness = async (dx: number) => {
    const [r, , b] = await pixel(page, x + dx, y);
    return r / Math.max(1, b);
  };
  const middle = await redness(0);
  expect(middle).toBeGreaterThan(1.5);
  // the wall on both sides of it
  expect(await redness(-0.12 * view.height)).toBeLessThan(1.3);
  expect(await redness(0.12 * view.height)).toBeLessThan(1.3);
});

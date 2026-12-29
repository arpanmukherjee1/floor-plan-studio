import { test, expect } from '@playwright/test';
import { call, waitBootstrapped } from './helpers';

test('every catalog item loads in the 3D view without errors', async ({ page }) => {
  test.setTimeout(150_000);
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().startsWith('[textures]')) problems.push(m.text());
  });
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);

  // rows of six, 3 m apart, in an empty project
  const count = await page.evaluate(async () => {
    const path = '/src/catalog/registry.ts';
    const { getCatalog } = await import(/* @vite-ignore */ path);
    const { call } = (window as any).__floorplan; // eslint-disable-line @typescript-eslint/no-explicit-any
    await call('reset');
    const project = structuredClone(call('getProject'));
    project.building.floors[0].items = getCatalog().map((def: { id: string }, i: number) => ({
      id: def.id,
      source: { kind: 'catalog', catalogItemId: def.id },
      transform: { position: { x: (i % 6) * 3, y: 0, z: Math.floor(i / 6) * 3 }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } },
    }));
    call('loadProject', project);
    call('setMode', 'walkthrough');
    return project.building.floors[0].items.length;
  });
  expect(count).toBeGreaterThan(90);
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 120_000 }).toBe(true);
  expect(problems).toEqual([]);
});

test('catalog thumbnails are images', async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  const sizes = await page.evaluate(async () => {
    const path = '/src/render3d/items/thumbnails.ts';
    const { getThumbnail } = await import(/* @vite-ignore */ path);
    const widths: number[] = [];
    for (const id of ['sofa.3seat', 'pendant.light', 'plant']) {
      const img = new Image();
      img.src = await getThumbnail(id);
      await img.decode();
      widths.push(img.naturalWidth);
    }
    return widths;
  });
  expect(sizes).toEqual([256, 256, 256]);
});

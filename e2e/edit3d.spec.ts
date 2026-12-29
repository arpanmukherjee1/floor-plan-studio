import { test, expect, type Page } from '@playwright/test';
import { call, getState, waitBootstrapped } from './helpers';

// Selecting, moving, painting and placing directly in the 3D view. Runs in the fast (flat) quality,
// except for the picture at the end.

type XYZ = [number, number, number];

async function enter3D(page: Page) {
  await call(page, 'setQuality', 'flat');
  await page.getByTestId('mode-walkthrough').click();
  await expect.poll(async () => call(page, 'cameraReady')).toBe(true);
  await expect.poll(async () => call(page, 'sceneReady'), { timeout: 30_000 }).toBe(true);
  await expect(page.getByTestId('loading-veil')).toHaveCSS('opacity', '0', { timeout: 30_000 });
  await call(page, 'setCamera', [0, 8, 3], [0, 0, 0]);
  await page.waitForTimeout(500); // orbit damping settles
}

/** A 6 x 4 m room centred on the origin, seen from above so the near wall hides nothing, in 3D. */
async function openRoom(page: Page, withSofa = true) {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'reset');
  for (const w of [[-3, -2, 3, -2], [3, -2, 3, 2], [3, 2, -3, 2], [-3, 2, -3, -2]]) await call(page, 'addWall', ...w);
  await expect.poll(async () => (await getState(page)).rooms).toBe(1);
  if (withSofa) {
    await page.getByTestId('catalog-sofa.3seat').click();
    await call(page, 'centerView');
    const c = (await call(page, 'worldToClient', 0, 0)) as { x: number; y: number };
    await page.mouse.click(c.x, c.y);
    await call(page, 'setTool', 'select');
  }
  await enter3D(page);
}

async function at(page: Page, p: XYZ) {
  return (await call(page, 'worldToClient3D', ...p)) as { x: number; y: number };
}
async function click3D(page: Page, p: XYZ) {
  const c = await at(page, p);
  await page.mouse.move(c.x, c.y);
  await page.mouse.click(c.x, c.y);
}
async function drag3D(page: Page, from: XYZ, to: XYZ) {
  const a = await at(page, from);
  const b = await at(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 6 });
  await page.mouse.move(b.x, b.y, { steps: 6 });
  await page.mouse.up();
}
const floor = async (page: Page) => ((await call(page, 'getProject')) as any).building.floors[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
const SEAT: XYZ = [0, 0.45, 0.1];

test('select, move with wall snapping, rotate, undo', async ({ page }) => {
  await openRoom(page);
  await click3D(page, SEAT);
  expect((await getState(page)).selection).toBe(1);
  await expect(page.getByTestId('selection-bar')).toContainText('3-Seat Sofa');
  await expect(page.getByTestId('properties-panel')).toBeVisible();

  // towards the back wall: the sofa ends flush against it
  await drag3D(page, SEAT, [0.8, 0.45, -1.3]);
  const moved = (await floor(page)).items[0].transform.position;
  expect(moved.x).toBeGreaterThan(0.5);
  expect(moved.z).toBeLessThan(-1.4);
  expect(moved.z).toBeGreaterThan(-1.56); // wall face -1.95 + half depth 0.45, less what the back bulges

  await call(page, 'undo'); // the whole drag is one step
  expect((await floor(page)).items[0].transform.position).toMatchObject({ x: 0, z: 0 });
  await call(page, 'redo');

  await page.keyboard.press('r');
  expect((await floor(page)).items[0].transform.rotationY).toBeCloseTo(Math.PI / 12);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+d');
  expect((await floor(page)).items).toHaveLength(2);
  await page.keyboard.press('Delete');
  expect((await floor(page)).items).toHaveLength(1);
});

test('turn an item with the ring', async ({ page }) => {
  await openRoom(page);
  await click3D(page, SEAT);
  const r = 1.28; // ring radius of the 2.1 x 0.9 sofa
  await drag3D(page, [0, 0.03, r], [r, 0.03, 0]);
  expect((await floor(page)).items[0].transform.rotationY).toBeCloseTo(-Math.PI / 2, 1);
  await call(page, 'undo');
  expect((await floor(page)).items[0].transform.rotationY).toBe(0);
});

test('dragging empty space still orbits', async ({ page }) => {
  await openRoom(page);
  await page.keyboard.press('Escape'); // a newly placed item is selected
  await drag3D(page, SEAT, [1.5, 0.45, 0.5]); // not selected, so this is a camera move
  expect((await floor(page)).items[0].transform.position).toMatchObject({ x: 0, z: 0 });
});

test('repaint a wall side and the floor, then undo', async ({ page }) => {
  await openRoom(page, false);
  await click3D(page, [0, 1.5, -1.95]); // inside of the back wall
  await page.getByTestId('tab-materials').click();
  await expect(page.getByTestId('material-target')).toContainText('Wall');
  await page.getByTestId('material-mat.paint.sage').click();
  let f = await floor(page);
  expect([f.walls[0].leftMaterialId, f.walls[0].rightMaterialId].filter(Boolean)).toEqual(['mat.paint.sage']);

  await click3D(page, [0.5, 0, 0.5]);
  await expect(page.getByTestId('material-target')).toContainText('Floor');
  await page.getByTestId('material-mat.tile.slate').click();
  expect((await floor(page)).rooms[0].floorMaterialId).toBe('mat.tile.slate');

  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  f = await floor(page);
  expect(f.rooms[0].floorMaterialId).toBe('mat.wood.oak');
  expect(f.walls[0].leftMaterialId ?? f.walls[0].rightMaterialId).toBeUndefined();
});

test('paint with a brush and drop a swatch on a surface', async ({ page }) => {
  await openRoom(page, false);
  await page.getByTestId('tab-materials').click();
  await page.getByTestId('material-mat.wood.herringbone').click(); // nothing selected: becomes the brush
  await click3D(page, [0.5, 0, 0.5]);
  expect((await floor(page)).rooms[0].floorMaterialId).toBe('mat.wood.herringbone');
  await page.keyboard.press('Escape');

  const to = await at(page, [0, 1.5, -1.95]);
  const canvas = page.locator('[data-testid="scene-3d"] canvas').first();
  const box = (await canvas.boundingBox())!;
  await page.getByTestId('material-mat.paint.navy').dragTo(canvas, { targetPosition: { x: to.x - box.x, y: to.y - box.y } });
  const w = (await floor(page)).walls[0];
  expect([w.leftMaterialId, w.rightMaterialId]).toContain('mat.paint.navy');
});

test('place from the catalog, then replace keeping the spot', async ({ page }) => {
  await openRoom(page, false);
  await page.getByTestId('catalog-armchair').click();
  await click3D(page, [1, 0, 0.5]);
  let items = (await floor(page)).items;
  expect(items).toHaveLength(1);
  expect(items[0].transform.position.x).toBeCloseTo(1, 1);
  expect((await getState(page)).selection).toBe(1); // ready to adjust

  await page.getByTestId('sel-replace').click();
  await page.getByTestId('catalog-ottoman').click();
  const after = (await floor(page)).items;
  expect(after[0].source.catalogItemId).toBe('ottoman');
  expect(after[0].transform).toEqual(items[0].transform);
  items = after;
  await page.keyboard.press('Control+z');
  expect((await floor(page)).items[0].source.catalogItemId).toBe('armchair');
});

test('a design style restyles the home in one step', async ({ page }) => {
  await openRoom(page);
  await page.getByTestId('tab-styles').click();
  await page.getByTestId('style-midcentury').click();
  let f = await floor(page);
  expect(f.rooms[0].floorMaterialId).toBe('mat.wood.herringbone');
  expect(f.items[0].materialOverrides.body).toBe('mat.fabric.velvet');
  await page.keyboard.press('Control+z');
  f = await floor(page);
  expect(f.rooms[0].floorMaterialId).toBe('mat.wood.oak');
});

test('pictures: selection and placement in realistic quality', async ({ page }) => {
  await openRoom(page);
  await call(page, 'setQuality', 'realistic');
  await call(page, 'setCamera', [3.2, 4.4, 5.2], [0, 0.3, -0.2]);
  await page.waitForTimeout(1500);
  await click3D(page, SEAT);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'test-results/edit3d-selected.png' });
  await page.getByTestId('tab-catalog').click();
  await page.getByTestId('catalog-floor.lamp').click();
  const c = await at(page, [1.7, 0, -1.4]);
  await page.mouse.move(c.x, c.y);
  await page.mouse.move(c.x + 1, c.y);
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/edit3d-placing.png' });
  await page.keyboard.press('Escape');
  await click3D(page, [-1, 1.8, -1.95]);
  await page.getByTestId('tab-materials').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/edit3d-wall.png' });
});

/** Adds items to the room's project and reopens it in 3D. `items` override a copy of the sofa. */
async function addItems(page: Page, items: object[], customObjects: object[] = []) {
  const project = (await call(page, 'getProject')) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const placed = project.building.floors[0].items;
  placed.push(...items.map((it) => ({ ...placed[0], ...it })));
  project.customObjects = customObjects;
  await call(page, 'loadProject', project); // goes back to the plan
  await enter3D(page);
}
const spot = (x: number, y: number, z: number) => ({ position: { x, y, z }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } });

test('overlapping furniture is flagged while dragging', async ({ page }) => {
  await openRoom(page);
  await addItems(page, [{ id: 'sofa2', transform: spot(0, 0, 1.3) }]);
  await click3D(page, SEAT);
  const from = await at(page, SEAT);
  const to = await at(page, [0, 0.45, 1]);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await expect(page.getByTestId('selection-bar')).toContainText('Overlaps');
  await page.mouse.up();
});

test('wall-mounted objects slide along the wall', async ({ page }) => {
  await openRoom(page);
  const part = {
    id: 'p', name: 'Board', shape: 'box', size: { x: 0.8, y: 0.6, z: 0.05 }, position: { x: 0, y: 0.3, z: 0 }, rotation: { x: 0, y: 0, z: 0 },
    materialId: 'mat.wood.walnut', bevel: 0, subdivision: 0, taper: 0, twist: 0, bend: 0,
  };
  await addItems(
    page,
    [{ id: 'art1', source: { kind: 'custom', customObjectId: 'art' }, materialOverrides: {}, transform: spot(-1.5, 0.2, -1.925) }],
    [{ id: 'art', name: 'Picture', mount: 'wall', parts: [part] }],
  );
  // hangs at 1.2 m by itself, y is added to that
  const art: XYZ = [-1.5, 1.7, -1.9];
  await click3D(page, art);
  await expect(page.getByTestId('selection-bar')).toContainText('Picture');
  await drag3D(page, art, [1, 1.9, -1.9]);
  const moved = (await floor(page)).items[1].transform.position;
  expect(moved.x).toBeCloseTo(1, 1);
  expect(moved.y).toBeCloseTo(0.4, 1);
  expect(moved.z).toBeCloseTo(-1.925, 2); // still flat on the wall
});

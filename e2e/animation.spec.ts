import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { call, waitBootstrapped } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */

const project = (page: Page): Promise<any> => call(page, 'getProject');
const film = (page: Page): Promise<any> => call(page, 'film');

async function open3D(page: Page) {
  await call(page, 'setMode', 'walkthrough');
  await page.waitForFunction(() => {
    const f = (window as any).__floorplan;
    return f.handlers.film && f.call('sceneReady');
  }, null, { timeout: 60_000 });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?e2e=1');
  await waitBootstrapped(page);
  await call(page, 'loadProject', null); // the small sample
  await expect.poll(async () => (await project(page)).building.floors[0].rooms.length).toBeGreaterThan(0);
});

/** An object with a fan on top that turns and a drawer that opens on a click, one metre into the room. */
async function placeMachine(page: Page, animation: object) {
  const p = await project(page);
  const part = (id: string, position: object, size: object) => ({ id, name: id, shape: 'box', size, position, rotation: { x: 0, y: 0, z: 0 }, bevel: 0, subdivision: 0, taper: 0, twist: 0, bend: 0, materialId: p.materials[0].id });
  p.customObjects = [{
    id: 'machine', name: 'Machine', mount: 'floor', animation,
    parts: [part('body', { x: 0, y: 0.5, z: 0 }, { x: 0.8, y: 1, z: 0.6 }), part('arm', { x: 0, y: 1.1, z: 0 }, { x: 1.2, y: 0.08, z: 0.12 })],
  }];
  const at = p.building.floors[0].rooms[0].boundary.reduce((s: any, c: any, _: number, all: any[]) => ({ x: s.x + c.x / all.length, y: s.y + c.y / all.length }), { x: 0, y: 0 });
  p.building.floors[0].items = [{ id: 'm1', source: { kind: 'custom', customObjectId: 'machine' }, transform: { position: { x: at.x, y: 0, z: at.y }, rotationY: 0, scale: { x: 1, y: 1, z: 1 } } }];
  await call(page, 'loadProject', p);
  await open3D(page);
  await call(page, 'setCamera', [at.x, 5.5, at.y + 4], [at.x, 0.8, at.y]);
  return at as { x: number; y: number };
}
const matrixOf = (page: Page, id: string): Promise<number[]> => call(page, 'partMatrix', id);

test('an object turns by itself without disturbing light, picking or idling', async ({ page }) => {
  await placeMachine(page, {
    duration: 2, repeat: 'loop', trigger: 'always',
    tracks: [{ id: 't', target: { kind: 'part', id: 'arm' }, channel: 'turn', axis: 'y', keys: [{ t: 0, v: 0 }, { t: 2, v: Math.PI * 2 }], easing: 'linear' }],
  });
  const before = await matrixOf(page, 'arm');
  await page.waitForTimeout(350);
  expect(await matrixOf(page, 'arm')).not.toEqual(before);
  // the light bake must not see it as an edit
  await expect.poll(() => call(page, 'sceneReady'), { timeout: 30_000 }).toBe(true);
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(150);
    expect(await call(page, 'sceneReady')).toBe(true);
  }
  // it can still be selected
  const box = (await page.getByTestId('scene-3d').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(async () => ((await call(page, 'getState')) as any).selection).toBe(1);
  // a photo is a still
  await call(page, 'setRender', 'photo');
  await page.waitForTimeout(300);
  const still = await matrixOf(page, 'arm');
  await page.waitForTimeout(400);
  expect(await matrixOf(page, 'arm')).toEqual(still);
});

test('a click opens and closes, and nothing moves in between', async ({ page }) => {
  await placeMachine(page, {
    duration: 0.4, repeat: 'once', trigger: 'click',
    tracks: [{ id: 't', target: { kind: 'object' }, channel: 'move', axis: 'x', keys: [{ t: 0, v: 0 }, { t: 0.4, v: 0.3 }], easing: 'smooth' }],
  });
  const x = async () => (await matrixOf(page, 'body'))[12];
  const box = (await page.getByTestId('scene-3d').boundingBox())!;
  const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const rest = await x();
  await page.waitForTimeout(500);
  expect(await x()).toBe(rest);
  await click();
  await expect.poll(x).toBeCloseTo(rest + 0.3, 3);
  await click();
  await expect.poll(x).toBeCloseTo(rest, 3);
});

test('movements are made, tuned and tried in the Object Studio', async ({ page }) => {
  await call(page, 'setMode', 'objects');
  await page.getByTestId('studio-library').waitFor({ timeout: 30_000 });
  await call(page, 'studioTemplate', 'cabinet');
  await page.getByTestId('movement-spin').click();
  await expect(page.getByTestId('movement-timeline')).toBeVisible();
  const object = () => call(page, 'studioObject') as Promise<any>;
  expect((await object()).animation).toMatchObject({ repeat: 'loop', trigger: 'always', tracks: [{ target: { kind: 'object' }, channel: 'turn', axis: 'y' }] });

  // it plays, and goes back to rest
  await expect(page.getByTestId('movement-rest')).toBeEnabled();
  await page.waitForTimeout(500);
  mkdirSync('shots', { recursive: true });
  await page.screenshot({ path: 'shots/studio-movement.png' });
  await page.getByTestId('movement-rest').click();
  await expect(page.getByTestId('movement-rest')).toBeDisabled();

  // a second movement for one part, then a key changed by hand and by dragging
  await page.getByTestId('part-row').first().click();
  await page.getByTestId('movement-bob').click();
  await expect(page.getByTestId('movement-track')).toHaveCount(2);
  const keys = page.getByTestId('movement-track').nth(1).getByTestId('movement-key');
  await keys.nth(1).click();
  await page.getByTestId('key-value').fill('12');
  await page.getByTestId('key-value').press('Enter');
  await expect.poll(async () => (await object()).animation.tracks[1].keys[1].v).toBeCloseTo(0.12);
  const from = (await keys.nth(1).boundingBox())!;
  const time = (await object()).animation.tracks[1].keys[1].t;
  await page.mouse.move(from.x + 6, from.y + 6);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 6, { steps: 4 });
  await page.mouse.up();
  expect((await object()).animation.tracks[1].keys[1].t).toBeGreaterThan(time);
  await call(page, 'undo'); // the drag was one step
  expect((await object()).animation.tracks[1].keys[1].t).toBe(time);

  await page.getByTestId('movement-duration').fill('3');
  await page.getByTestId('movement-duration').press('Enter');
  await expect.poll(async () => (await object()).animation.duration).toBe(3);
  await page.getByTestId('movement-trigger').selectOption('click');
  expect((await object()).animation.trigger).toBe('click');
});

test('a film is made, changed, played and leaves everything as it was', async ({ page }) => {
  test.setTimeout(120_000); // waits for the light twice, on a graphics card shared with other tests
  await open3D(page);
  const hour = (await project(page)).site.timeOfDay;
  await page.getByTestId('films-toggle').click();
  await page.getByTestId('film-make-daynight').click();
  await expect(page.getByTestId('film-shot')).toHaveCount(3);

  await call(page, 'setCamera', [2, 1.5, 2], [4, 1.1, 4]);
  await page.getByTestId('film-add-view').click();
  await expect(page.getByTestId('film-shot')).toHaveCount(4);
  await page.getByTestId('shot-caption').fill('My corner');
  await page.getByTestId('shot-earlier').click();
  await page.screenshot({ path: 'shots/film-strip.png' });
  let shots = (await project(page)).films[0].shots;
  expect(shots.map((s: any) => s.caption)).toEqual(['Morning', 'Afternoon', 'My corner', 'Evening']);
  expect(shots[2].camera[0].position[0]).toBeCloseTo(2, 1);
  await call(page, 'setCamera', [3, 1.5, 2], [4, 1.1, 4]);
  await page.getByTestId('shot-add-point').click();
  await page.getByTestId('shot-build').check();
  shots = (await project(page)).films[0].shots;
  expect(shots[2]).toMatchObject({ build: [0, 1], camera: [{}, {}] });

  const view = (await call(page, 'cameraView')) as any;
  await page.getByTestId('film-play').click();
  await expect.poll(async () => (await film(page)).status, { timeout: 40_000 }).toBe('playing');
  await expect.poll(async () => (await film(page)).time).toBeGreaterThan(1);
  await expect(page.getByTestId('film-caption')).toHaveText('Morning');
  expect((await film(page)).timeOfDay).not.toBeNull();
  await call(page, 'seekFilm', 20);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('film-screen')).toHaveCount(0);
  await expect(page.getByTestId('film-strip')).toBeVisible();
  await expect.poll(async () => ((await call(page, 'cameraView')) as any).position[0]).toBeCloseTo(view.position[0], 1);
  expect((await project(page)).site.timeOfDay).toBe(hour);
  expect(await call(page, 'hiddenObjects')).toBe(0);
});

test('a film is saved as a video that plays', async ({ page }) => {
  test.setTimeout(120_000);
  await open3D(page);
  const short = { id: 'f', name: 'Short film', shots: [{ id: 's', duration: 1.5, caption: 'Hello', fov: 50, timeOfDay: [15, 17], build: [0.4, 1], camera: [{ position: [9, 5, 9], target: [2, 1, 2] }, { position: [7, 5, 10], target: [2, 1, 2] }] }] };
  const downloading = page.waitForEvent('download', { timeout: 100_000 });
  await call(page, 'playFilm', short, { save: true });
  const file = await downloading;
  expect(file.suggestedFilename()).toMatch(/^short-film\.(mp4|webm)$/i);
  const bytes = readFileSync((await file.path())!);
  writeFileSync(`shots/${file.suggestedFilename()}`, bytes);
  const video = await page.evaluate(async ([b64, type]) => {
    const v = document.createElement('video');
    v.muted = true;
    // a blob, as the site's security policy allows no data: videos
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type }));
    await new Promise((ok, bad) => { v.onloadeddata = ok; v.onerror = () => bad(new Error(v.error?.message ?? 'unreadable')); });
    v.currentTime = 1;
    await new Promise((ok) => (v.onseeked = ok));
    const c = Object.assign(document.createElement('canvas'), { width: 16, height: 9 });
    const g = c.getContext('2d')!;
    g.drawImage(v, 0, 0, 16, 9);
    const light = g.getImageData(0, 0, 16, 9).data.reduce((s, x, i) => s + (i % 4 < 3 ? x : 0), 0) / (16 * 9 * 3);
    return { duration: v.duration, width: v.videoWidth, height: v.videoHeight, light };
  }, [bytes.toString('base64'), file.suggestedFilename().endsWith('mp4') ? 'video/mp4' : 'video/webm'] as const);
  expect(video.duration).toBeCloseTo(1.5, 1);
  expect(video.height).toBe(1080);
  expect(video.light).toBeGreaterThan(25);
  await expect.poll(async () => (await film(page)).status).toBe('idle');
});

test('things that move by themselves keep still for people who asked for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await placeMachine(page, {
    duration: 1, repeat: 'loop', trigger: 'always',
    tracks: [{ id: 't', target: { kind: 'part', id: 'arm' }, channel: 'turn', axis: 'y', keys: [{ t: 0, v: 0 }, { t: 1, v: Math.PI * 2 }], easing: 'linear' }],
  });
  const before = await matrixOf(page, 'arm');
  await page.waitForTimeout(400);
  expect(await matrixOf(page, 'arm')).toEqual(before);
});

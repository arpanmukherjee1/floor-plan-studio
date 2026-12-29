// Library pictures of the Object Studio templates. Run after changing a template's look:
//   node scripts/template-pictures.mjs [id,id]      writes public/assets/thumbnails/objects/<id>.webp
// Needs this checkout's dev server on FP_PORT (default 5173).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { acquire } from './gpu-lock.mjs';

const dir = path.resolve('public/assets/thumbnails/objects');
const only = process.argv[2]?.split(',');
const release = await acquire();
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${process.env.FP_PORT ?? 5173}/?e2e=1`);
  await page.waitForFunction(() => window.__floorplan?.handlers.getState && window.__floorplan.call('getState').bootstrapped);
  await page.evaluate(() => window.__floorplan.call('setMode', 'objects'));
  await page.getByTestId('studio-library').waitFor();
  const all = await page.$$eval('button[data-testid^=template-]', (els) => els.map((e) => e.dataset.testid.slice('template-'.length)));
  fs.mkdirSync(dir, { recursive: true });
  for (const id of only ?? all) {
    const url = await page.evaluate((x) => window.__floorplan.call('templatePicture', x), id);
    fs.writeFileSync(path.join(dir, `${id}.webp`), Buffer.from(url.split(',')[1], 'base64'));
    console.log(id);
  }
} finally {
  await browser.close();
  release();
}

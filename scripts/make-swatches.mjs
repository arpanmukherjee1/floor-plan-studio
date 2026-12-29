// Make the small previews shown in the materials browser: public/assets/textures/<set>/swatch.jpg (192 px).
// Run after adding a texture set:  node scripts/make-swatches.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { acquire } from './gpu-lock.mjs';

const root = path.resolve('public/assets/textures');
const release = await acquire();
const browser = await chromium.launch();
const page = await browser.newPage();
for (const set of fs.readdirSync(root)) {
  const src = path.join(root, set, 'diff.jpg');
  const out = path.join(root, set, 'swatch.jpg');
  if (!fs.existsSync(src) || fs.existsSync(out)) continue;
  const url = `data:image/jpeg;base64,${fs.readFileSync(src, 'base64')}`;
  const small = await page.evaluate(async (u) => {
    const img = new Image();
    img.src = u;
    await img.decode();
    // halve repeatedly: one big step would alias fine weaves
    let from = img, size = img.naturalWidth;
    while (size > 192) {
      size = Math.max(192, size >> 1);
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(from, 0, 0, size, size);
      from = c;
    }
    return from.toDataURL('image/jpeg', 0.82).split(',')[1];
  }, url);
  fs.writeFileSync(out, Buffer.from(small, 'base64'));
  console.log(set);
}
await browser.close();
release();

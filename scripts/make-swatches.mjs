// Make the small previews (192 px) shown in the materials browser, in public/assets/textures/<set>:
//   swatch.jpg  the photo      relief.jpg  its weave in mid-grey, laid over a colour for tinted materials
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
  const out = (name) => path.join(root, set, `${name}.jpg`);
  if (!fs.existsSync(src) || fs.existsSync(out('relief'))) continue;
  const url = `data:image/jpeg;base64,${fs.readFileSync(src, 'base64')}`;
  const [swatch, relief] = await page.evaluate(async (u) => {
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
    const jpeg = (c) => c.toDataURL('image/jpeg', 0.82).split(',')[1];
    const photo = jpeg(from);
    const ctx = from.getContext('2d');
    const data = ctx.getImageData(0, 0, size, size);
    const d = data.data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const k = 128 / (sum / (d.length / 4)); // mid-grey leaves the colour underneath unchanged in soft-light
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = d[i] * k;
    ctx.putImageData(data, 0, 0);
    return [photo, jpeg(from)];
  }, url);
  fs.writeFileSync(out('swatch'), Buffer.from(swatch, 'base64'));
  fs.writeFileSync(out('relief'), Buffer.from(relief, 'base64'));
  console.log(set);
}
await browser.close();
release();

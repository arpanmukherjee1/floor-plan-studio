// Contact sheet of catalog items, and the thumbnails the catalog panel shows.
//
//   node scripts/catalog-sheet.mjs --out shots/sheet.png            every item
//   --ids sofa.3seat,armchair   only these        --cat kitchen     only one category
//   --split                     one sheet per category: sheet-seating.png, …
//   --size 320                  picture size      --cols 6          pictures per row
//   --turn 0.55,2.6             camera turns in radians, one picture each (0 = front)
//   --set body=mat.leather.brown,legs=mat.metal.brass               material overrides
//   --write                     save public/assets/thumbnails/<id>.webp; run after changing an item's look
// Starts a dev server on FP_PORT when none is running.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { acquire } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const base = `http://localhost:${process.env.FP_PORT ?? 5173}`;
const out = path.resolve(opt('out', 'shots/sheet.png'));
const size = Number(opt('size', '256'));
const turns = opt('turn', '0.55').split(',').map(Number);
const cols = Number(opt('cols', String(Math.max(1, Math.floor(6 / turns.length)) * turns.length)));
const overrides = Object.fromEntries(opt('set', '').split(',').filter(Boolean).map((p) => p.split('=')));
const write = args.includes('--write');
const up = () => fetch(base).then((r) => r.ok, () => false);

const release = await acquire();
let server;
if (!(await up())) {
  server = spawn('npm run dev', { shell: true, stdio: 'ignore' });
  for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200));
}
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await browser.newPage();
  const report = (m) => console.log('PAGE', m.slice(0, 500));
  page.on('pageerror', (e) => report(e.message));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && report(m.text()));
  await page.goto(`${base}/?e2e=1`);
  // a cold dev server reloads the page once while it bundles dependencies
  const warm = () => page.evaluate(() => import('/src/render3d/items/thumbnailRenderer.ts').then(() => true));
  await warm().catch(() => {});
  await page.waitForTimeout(1500);
  await page.waitForLoadState();
  await warm();
  const items = await page.evaluate(
    async ([ids, cat]) => {
      const { getCatalog } = await import('/src/catalog/registry.ts');
      return getCatalog()
        .filter((d) => (!ids || ids.includes(d.id)) && (!cat || d.category === cat))
        .map((d) => ({ id: d.id, category: d.category }));
    },
    [opt('ids')?.split(','), opt('cat')],
  );
  const sheets = {};
  for (const it of items) {
    for (const turn of write ? [0.55] : turns) {
      const url = await page.evaluate(
        async ([id, o]) => {
          const { getCatalogItem } = await import('/src/catalog/registry.ts');
          const { renderItemThumbnail } = await import('/src/render3d/items/thumbnailRenderer.ts');
          return renderItemThumbnail(getCatalogItem(id), o);
        },
        [it.id, { size: write ? 256 : size, turn, materialOverrides: overrides }],
      );
      (sheets[args.includes('--split') ? it.category : ''] ??= []).push(`<figure><img src="${url}"><figcaption>${it.id}</figcaption></figure>`);
      if (write) {
        fs.mkdirSync('public/assets/thumbnails', { recursive: true });
        fs.writeFileSync(`public/assets/thumbnails/${it.id}.webp`, Buffer.from(url.split(',')[1], 'base64'));
      }
    }
  }
  await page.setViewportSize({ width: cols * size, height: 400 });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  for (const [category, cells] of Object.entries(sheets)) {
    await page.setContent(
      `<style>body{margin:0;background:#dcdcda;font:12px sans-serif;display:grid;grid-template-columns:repeat(${cols},${size}px)}
       figure{margin:0;position:relative}img{width:${size}px;display:block}figcaption{position:absolute;left:6px;top:4px}</style>${cells.join('')}`,
    );
    const file = category ? out.replace(/(\.\w+)$/, `-${category}$1`) : out;
    await page.screenshot({ path: file, fullPage: true });
    console.log(file);
  }
} catch (e) {
  failed = true;
  console.log('FAILED', e.message);
} finally {
  await browser.close();
  if (server) try { execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' }); } catch { server.kill(); }
  release();
}
process.exit(failed ? 1 : 0);

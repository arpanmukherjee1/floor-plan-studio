// Contact sheet: pictures of a film, or of the live view, through time. Used to review animations.
//
//   node scripts/film-sheet.mjs --film flythrough --out shots/fly.png
//   --film     flythrough | building | daynight | services | path to a film .json
//   --live 2   no film: a picture every so many seconds of the live view (see --cam)
//   --project  home (default) | sample | path to an exported project .json
//   --frames 15   --cam px,py,pz:tx,ty,tz   --eval "js run in the page first"   --from 0 --to 40 (seconds of the film)
// Needs a dev server on FP_PORT (starts one when none runs).
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { acquire } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const base = `http://localhost:${process.env.FP_PORT ?? 5173}`;
const out = path.resolve(opt('out', 'shots/film.png'));
const frames = Number(opt('frames', '15'));
const [W, H] = [960, 540];
const up = () => fetch(base).then((r) => r.ok, () => false);

const release = await acquire();
let server;
if (!(await up())) {
  server = spawn('npm run dev', { shell: true, stdio: 'ignore' });
  for (let i = 0; i < 150 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200));
}
const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await page.goto(`${base}/?e2e=1`);
  const call = (name, ...a) => page.evaluate(([n, x]) => window.__floorplan.call(n, ...x), [name, a]);
  await page.waitForFunction(() => window.__floorplan?.handlers.getState && window.__floorplan.call('getState').bootstrapped);
  const project = opt('project', 'home');
  await call('loadProject', project === 'sample' ? null : project === 'home' ? 'home' : JSON.parse(fs.readFileSync(project, 'utf8')));
  await page.waitForTimeout(400);
  if (opt('film') === 'services') {
    // a sample has no pipes and cables until they are planned
    await page.getByTestId('tab-services').click();
    await page.getByTestId('services-generate').click();
    await page.waitForTimeout(500);
  }
  await call('setMode', 'walkthrough');
  await page.addStyleTag({ content: '[data-testid=top-bar],[data-testid=right-panel],[data-ui-overlay]:not([data-testid=film-screen]){display:none!important}' });
  await page.waitForFunction(() => window.__floorplan.handlers.film && window.__floorplan.call('sceneReady'), null, { timeout: 180_000 });
  if (opt('eval')) await page.evaluate(opt('eval'));
  if (opt('cam')) await call('setCamera', ...opt('cam').split(':').map((v) => v.split(',').map(Number)));

  const pictures = [];
  const which = opt('film');
  if (which) {
    const film = which.endsWith('.json') ? JSON.parse(fs.readFileSync(which, 'utf8')) : await call('readyMadeFilm', which);
    const length = film.shots.reduce((s, x) => s + x.duration, 0);
    const [from, to] = [Number(opt('from', 0)), Number(opt('to', length))];
    await call('playFilm', film);
    await page.waitForFunction(() => window.__floorplan.call('film').status === 'playing', null, { timeout: 60_000 });
    for (let i = 0; i < frames; i++) {
      const t = from + ((i + 0.5) / frames) * (to - from);
      await call('seekFilm', t);
      await page.waitForTimeout(700);
      await page.waitForFunction(() => !window.__floorplan.call('skyPending'));
      await page.waitForTimeout(500);
      pictures.push({ label: `${t.toFixed(1)} s`, src: (await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64') });
    }
  } else
    for (let i = 0; i < frames; i++) {
      if (i) await page.waitForTimeout(Number(opt('live', '1')) * 1000);
      pictures.push({ label: `${(i * Number(opt('live', '1'))).toFixed(1)} s`, src: (await page.screenshot({ type: 'jpeg', quality: 85 })).toString('base64') });
    }
  const sheet = await browser.newPage({ viewport: { width: 1920, height: 400 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:14px system-ui;display:grid;grid-template-columns:repeat(${Math.min(4, frames)},1fr);gap:6px;padding:6px">${pictures
    .map((p) => `<figure style="margin:0"><img style="width:100%;display:block" src="data:image/jpeg;base64,${p.src}"><figcaption>${p.label}</figcaption></figure>`).join('')}</body>`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await sheet.screenshot({ path: out, fullPage: true });
  console.log(out);
} catch (e) {
  failed = true;
  console.log('FAILED', e.message);
} finally {
  await browser.close();
  if (server) try { execSync(`taskkill /pid ${server.pid} /T /F`, { stdio: 'ignore' }); } catch { server.kill(); }
  release();
}
process.exit(failed ? 1 : 0);

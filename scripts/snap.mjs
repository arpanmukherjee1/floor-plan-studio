// Screenshot the real app on the real GPU. Used for every visual review.
//
//   node scripts/snap.mjs --out shots/a.png --project sample --cam 1,1.6,1:4,1.2,4
//   --project  sample (default, small test flat) | home (furnished house with garden) | path to an exported project .json
//   --cam      px,py,pz:tx,ty,tz in world metres; repeat for several shots (…-1.png, …-2.png)
//   --render   live (default) | photo (path traced)      --samples 60   photo samples per pixel
//   --mode     walkthrough (default) | design | objects | scan
//   --roof / --size 1280x720 / --ui (keep the interface visible) / --eval "js run in the page first"
// Starts a dev server on FP_PORT when none is running.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { acquire } from './gpu-lock.mjs';

const args = process.argv.slice(2);
const all = (n) => args.flatMap((a, i) => (a === `--${n}` ? [args[i + 1]] : []));
const opt = (n, d) => all(n)[0] ?? d;
const has = (n) => args.includes(`--${n}`);
const port = Number(process.env.FP_PORT ?? 5173);
const base = `http://localhost:${port}`;
const out = path.resolve(opt('out', 'shots/snap.png'));
const [width, height] = opt('size', '1280x720').split('x').map(Number);
const up = () => fetch(base).then((r) => r.ok, () => false);

const release = await acquire();
let server;
if (!(await up())) {
  server = spawn('npm run dev', { shell: true, stdio: 'ignore', env: { ...process.env, FP_PORT: String(port) } });
  for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200));
}
const browser = await chromium.launch({
  // the headless shell cannot open a WebGPU device on Windows; full Chromium can
  channel: opt('render', 'live') === 'photo' ? 'chromium' : undefined,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu'],
});
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  const seen = new Set(); // GPU errors repeat every frame
  page.on('console', (m) => {
    const text = m.text().slice(0, 400);
    const kind = text.replace(/\d+/g, '#');
    if (m.type() !== 'error' || seen.has(kind) || seen.size > 20) return;
    seen.add(kind);
    console.log('CONSOLE', text);
  });
  await page.goto(`${base}/?e2e=1`);
  const call = (name, ...a) => page.evaluate(([n, x]) => window.__floorplan.call(n, ...x), [name, a]);
  await page.waitForFunction(() => window.__floorplan?.handlers.getState && window.__floorplan.call('getState').bootstrapped);
  const project = opt('project', 'sample');
  await call('loadProject', project === 'sample' ? null : project === 'home' ? 'home' : JSON.parse(fs.readFileSync(project, 'utf8')));
  await page.waitForTimeout(400); // room auto-detection is debounced
  await call('setMode', opt('mode', 'walkthrough'));
  if (has('roof')) await call('toggleRoof');
  if (opt('eval')) await page.evaluate(opt('eval'));
  if (!has('ui')) await page.addStyleTag({ content: '[data-ui-overlay]{visibility:hidden!important}[data-testid=top-bar],[data-testid=right-panel]{display:none!important}' });
  const cams = all('cam');
  const photo = opt('render', 'live') === 'photo';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  for (let i = 0; i < Math.max(1, cams.length); i++) {
    if (cams[i]) {
      await page.waitForFunction(() => window.__floorplan.call('cameraReady'));
      const [p, t] = cams[i].split(':').map((v) => v.split(',').map(Number));
      await call('setCamera', p, t);
    }
    if (opt('mode', 'walkthrough') === 'walkthrough') {
      await page.waitForFunction(() => window.__floorplan.call('sceneReady'), null, { timeout: 180_000 });
      await page.waitForTimeout(i ? 1500 : 5000); // the sharp frame follows once the view has settled, later the first time
      if (photo) {
        await call('setRender', 'photo');
        const want = Number(opt('samples', '60'));
        await page.waitForFunction((n) => (window.__floorplan.call('photoSamples') ?? 0) >= n, want, { timeout: 240_000, polling: 500 });
      }
    } else await page.waitForTimeout(800);
    const file = cams.length > 1 ? out.replace(/(\.\w+)$/, `-${i + 1}$1`) : out;
    await page.screenshot({ path: file });
    console.log(file);
    if (photo) await call('setRender', 'live');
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

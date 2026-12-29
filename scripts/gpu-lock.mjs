// Run a command while holding one of N machine-wide browser slots, so parallel checkouts
// don't exhaust RAM/GPU:  node scripts/gpu-lock.mjs npx playwright test e2e/editor.spec.ts
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SLOTS = Number(process.env.FP_BROWSER_SLOTS ?? 2);
const dir = path.join(os.tmpdir(), 'fp-browser-slots');

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export async function acquire() {
  fs.mkdirSync(dir, { recursive: true });
  for (;;) {
    for (let i = 0; i < SLOTS; i++) {
      const file = path.join(dir, `slot${i}`);
      try {
        fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
        const release = () => fs.rmSync(file, { force: true });
        process.once('exit', release);
        return release;
      } catch {
        const pid = Number(fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : 0);
        if (pid && !alive(pid)) fs.rmSync(file, { force: true });
      }
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const release = await acquire();
  const child = spawn(process.argv.slice(2).join(' '), { stdio: 'inherit', shell: true });
  child.on('exit', (code) => {
    release();
    process.exit(code ?? 1);
  });
}

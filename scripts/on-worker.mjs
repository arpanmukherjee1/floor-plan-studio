/**
 * Runs a command while the built app is served by the real Worker, with the headers of the published site. The dev server
 * sends no security policy, so this shows what the policy would block. Needs `npm run build` first. Usage:
 *   node scripts/on-worker.mjs node scripts/gpu-lock.mjs npx playwright test plan-import
 * Pick tests by file, not with -g "a|b": Windows would take the bar for a pipe.
 */
import { spawn, spawnSync } from 'node:child_process';

const PORT = Number(process.env.FP_PORT ?? 5173) + 3700;
const up = () => fetch(`http://localhost:${PORT}/`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
if (await up()) {
  console.error(`Port ${PORT} is taken.`);
  process.exit(1);
}
const server = spawn(`npx wrangler@4 dev --ip 127.0.0.1 --port ${PORT} --inspector-port ${PORT + 1}`, { shell: true, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
const stop = () => (process.platform === 'win32' ? spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']) : server.kill());
const end = Date.now() + 60_000;
while (!(await up())) {
  if (Date.now() > end || server.exitCode !== null) {
    stop();
    console.error('The Worker did not start. Try `npx wrangler dev` to see why.');
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 400));
}
const run = spawn(process.argv.slice(2).map((a) => (/[\s|]/.test(a) ? `"${a}"` : a)).join(' '), { shell: true, stdio: 'inherit', env: { ...process.env, FP_PORT: String(PORT) } });
run.on('exit', (code) => {
  stop();
  process.exit(code ?? 1);
});

/**
 * Tries the connector end to end: the real Worker on this computer (wrangler dev), the built app in a browser, and this
 * script in the part of Claude. Needs `npm run build` first. Usage: node scripts/connector-check.mjs [--url https://…]
 * With --url it only reads what a site publishes and checks that strangers are turned away.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { chromium } from '@playwright/test';

const given = process.argv.includes('--url') ? process.argv[process.argv.indexOf('--url') + 1] : null;
const PORT = Number(process.env.FP_PORT ?? 5173) + 3600;
const base = given ?? `http://127.0.0.1:${PORT}`;
let failed = 0;
const check = (what, ok, seen) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : `  ${JSON.stringify(seen)}`}`);
};
const post = (path, body, headers = {}) => fetch(base + path, { method: 'POST', headers: { 'content-type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

async function outside() {
  const none = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  const pointer = /resource_metadata="([^"]+)"/.exec(none.headers.get('www-authenticate') ?? '')?.[1];
  check('a stranger gets 401 and the way to sign in', none.status === 401 && pointer?.startsWith(base), [none.status, pointer]);
  const about = await (await fetch(pointer)).json();
  check('the resource is the address itself', about.resource === `${base}/mcp` && about.authorization_servers[0] === base, about);
  const server = await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json();
  check('sign-in uses PKCE', server.code_challenge_methods_supported?.includes('S256'), server);
  const made = `${'a'.repeat(43)}.${'b'.repeat(43)}`;
  check('a made-up token is refused', (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { authorization: `Bearer ${made}` })).status === 401);
  check('a made-up code is refused', (await post('/token', `grant_type=authorization_code&client_id=x&code=${made}&code_verifier=y&redirect_uri=z`)).status === 400);
  check('no other site may receive a permission', (await post('/register', { redirect_uris: ['https://evil.example/cb'] })).status === 400);
  check('no other site may give one', (await post('/connector/approve', {}, { origin: 'https://evil.example' })).status === 403);
  const page = await fetch(`${base}/authorize`);
  check('the Allow page can not be framed', page.status === 200 && page.headers.get('x-frame-options') === 'DENY' && (page.headers.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"), [...page.headers]);
  check('unknown addresses do not show the app', (await fetch(`${base}/connector/nothing`)).status === 404);
}

async function inside() {
  const redirect = 'http://localhost:9/callback';
  const verifier = randomBytes(32).toString('base64url');
  const client = await (await post('/register', { redirect_uris: [redirect], client_name: 'Check' })).json();
  const ask = new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: redirect, state: 's1', resource: `${base}/mcp`, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') });

  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const problems = [];
  const watch = (p) => p.on('console', (m) => m.type() === 'error' && !/ERR_CONNECTION_REFUSED|ERR_UNSAFE_PORT/.test(m.text()) && problems.push(m.text()));
  const app = await context.newPage();
  watch(app);
  await app.goto(`${base}/?e2e=1`);
  await app.getByTestId('top-bar').waitFor();

  const consent = await context.newPage();
  watch(consent);
  await consent.goto(`${base}/authorize?${ask}`);
  check('the page warns that a program on this computer asks', await consent.getByRole('alert').waitFor({ timeout: 5000 }).then(() => true, () => false));
  const went = new Promise((done) => consent.on('request', (r) => r.url().startsWith(redirect) && done(new URL(r.url()))));
  await consent.getByTestId('allow-confirm').click();
  const back = await went;
  check('Allow leads back with a code', back.searchParams.get('state') === 's1' && !!back.searchParams.get('code'), back.href);
  await consent.close();

  const form = new URLSearchParams({ grant_type: 'authorization_code', client_id: client.client_id, redirect_uri: redirect, code: back.searchParams.get('code'), code_verifier: verifier, resource: `${base}/mcp` });
  const tokens = await (await post('/token', String(form))).json();
  check('the code becomes tokens', !!tokens.access_token && !!tokens.refresh_token, tokens);
  let id = 0;
  const rpc = async (method, params) => {
    const res = await post('/mcp', { jsonrpc: '2.0', id: ++id, method, params }, { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json, text/event-stream' });
    return { status: res.status, ...(res.status === 200 ? await res.json() : {}) };
  };
  const tool = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;

  check('it introduces itself', (await rpc('initialize', { protocolVersion: '2025-06-18' })).result?.serverInfo.name === 'floor-plan-studio');
  const { tools } = (await rpc('tools/list')).result;
  check('it lists the tools', tools.length > 10 && tools.every((t) => t.inputSchema.type === 'object'), tools.length);
  await app.bringToFront();
  await app.waitForTimeout(1500);
  const read = await tool('read_project', {});
  check('it reads the open project', read && !read.isError, read);
  const built = await tool('edit_walls', { rooms: [{ name: 'Studio', corners: [[0, 0], [6, 0], [6, 4], [0, 4]] }] });
  check('it builds in the open tab', built?.content[0].text.includes('Studio') && (await app.evaluate(() => window.__floorplan.call('getState'))).walls === 4, built);
  const seen = await tool('show_view', { view: '3d' });
  check('it gets a picture of the 3D view', seen?.content.some((c) => c.type === 'image' && c.data.length > 8000), seen?.content.map((c) => c.text ?? c.data?.length));

  const film = await tool('make_film', { name: 'Check', shots: [{ subject: 'overall', move: 'still', duration: 0.5 }] });
  const video = app.waitForEvent('download', { timeout: 120_000 }).then((d) => d.suggestedFilename(), (e) => e.message);
  const saving = await tool('play_film', { save: true });
  check('it saves a film as a video', /^check\.(mp4|webm)$/.test(await video), [film?.content, saving?.content, await video]);

  const renewed = await (await post('/token', String(new URLSearchParams({ grant_type: 'refresh_token', client_id: client.client_id, refresh_token: tokens.refresh_token })))).json();
  check('the permission renews', !!renewed.access_token && renewed.refresh_token !== tokens.refresh_token, renewed);

  await app.getByTestId('assistant-toggle').click();
  await app.getByTestId('connect-plan').click();
  await app.getByTestId('connector-revoke').click();
  await app.getByTestId('connector-url').waitFor();
  check('Disconnect ends it at once', (await rpc('tools/list')).status === 401);
  check('nothing went wrong in the browser', !problems.length, problems);
  await browser.close();
}

let server;
if (!given) {
  server = spawn(`npx wrangler@4 dev --ip 127.0.0.1 --port ${PORT} --inspector-port ${PORT + 1}`, { shell: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
  let log = '';
  for (const s of [server.stdout, server.stderr]) s.on('data', (d) => (log += d));
  const end = Date.now() + 60_000;
  while (!(await fetch(`${base}/.well-known/oauth-authorization-server`).then((r) => r.ok, () => false))) {
    if (Date.now() > end || server.exitCode !== null) {
      console.error(log);
      stop();
      process.exit(1);
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}
function stop() {
  if (!server) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(server.pid), '/t', '/f']);
  else server.kill();
}
try {
  await outside();
  if (!given) await inside();
} catch (e) {
  failed++;
  console.error(e);
} finally {
  stop();
}
console.log(failed ? `${failed} failed` : 'All fine');
process.exit(failed ? 1 : 0);

import { deviceIdOf, randomSecret, redirectHost, type ApproveRequest } from '../src/connector/protocol';
import { deviceOf } from './grants';
import { goodTools } from './tools';
import type { RpcMessage } from './mcp';
import type { Relay } from './relay';

export { Relay } from './relay';

/**
 * The only server code: lets Claude's own apps reach the project open in a browser. Everything else is static files.
 * /mcp is the connector's address; the rest is the OAuth sign-in that ends on the app's Allow page.
 */

interface Env {
  ASSETS: { fetch: (request: Request | URL | string) => Promise<Response> };
  RELAY: { idFromName: (name: string) => unknown; get: (id: unknown) => Relay };
  /** For what a person's browser does: allowing and connecting. */
  FEW: Limiter;
  /** For what Claude's servers do. Many people share their addresses. */
  MANY: Limiter;
}
interface Limiter {
  limit: (by: { key: string }) => Promise<{ success: boolean }>;
}

/** Largest body in bytes. */
const LIMIT = { register: 20_000, approve: 300_000, token: 10_000, mcp: 1_000_000 };
const DEVICE = /^[A-Za-z0-9_-]{43}$/;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

const relayOf = (env: Env, device: string): Relay => env.RELAY.get(env.RELAY.idFromName(device));

/** Stops reading at the limit: the length a caller announces may be missing or wrong. */
export async function readBody(request: Request, most: number): Promise<string> {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let [text, size] = ['', 0];
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel();
      throw new SyntaxError('body');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

/** Who is asking, for the rate limits. One household has a whole /64 of IPv6 addresses. */
export function callerOf(address: string | null): string {
  if (!address?.includes(':')) return address ?? 'unknown';
  const [head, tail] = address.split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const all = address.includes('::') ? [...front, ...Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back] : front;
  return all.slice(0, 4).join(':');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      return await route(request, url, env);
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof TypeError) return json({ error: 'invalid_request' }, 400);
      throw e;
    }
  },
};

async function route(request: Request, { pathname, origin, searchParams }: URL, env: Env): Promise<Response> {
  const post = request.method === 'POST';
  const resource = `${origin}/mcp`;

  // Anyone can call these, so they are counted before anything is read, stored or woken up.
  const few = pathname === '/connector/approve' || pathname === '/connector/socket';
  if (few || (post && ['/register', '/token', '/mcp'].includes(pathname))) {
    const { success } = await (few ? env.FEW : env.MANY).limit({ key: `${pathname} ${callerOf(request.headers.get('cf-connecting-ip'))}` });
    if (!success) return json({ error: 'slow_down' }, 429, { 'retry-after': '60' });
  }

  if (pathname === '/.well-known/oauth-protected-resource' || pathname === '/.well-known/oauth-protected-resource/mcp')
    return json({ resource, authorization_servers: [origin], bearer_methods_supported: ['header'], resource_name: 'Floor Plan Studio' });

  if (pathname === '/.well-known/oauth-authorization-server')
    return json({
      issuer: origin, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, registration_endpoint: `${origin}/register`,
      response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'],
    });

  if (pathname === '/register' && post) {
    const wanted = JSON.parse(await readBody(request, LIMIT.register)) as { redirect_uris?: unknown; client_name?: unknown };
    const uris = wanted.redirect_uris;
    // Nothing is stored: only Claude's own addresses are ever accepted, for every client alike.
    if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => typeof u === 'string' && redirectHost(u))) return json({ error: 'invalid_redirect_uri' }, 400);
    return json(
      {
        client_id: randomSecret(), client_id_issued_at: Math.floor(Date.now() / 1000), client_name: String(wanted.client_name ?? 'Claude').slice(0, 100), redirect_uris: uris,
        token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      },
      201,
    );
  }

  // the Allow page is part of the app, because only this browser knows its own secret
  if (pathname === '/authorize' && request.method === 'GET') {
    const page = await env.ASSETS.fetch(new URL('/', origin));
    const headers = new Headers(page.headers);
    headers.set('cache-control', 'no-store');
    headers.set('x-frame-options', 'DENY');
    return new Response(page.body, { status: page.status, headers });
  }

  if (pathname === '/connector/approve' && post) {
    if (request.headers.get('origin') !== origin) return json({ error: 'forbidden' }, 403);
    const r = JSON.parse(await readBody(request, LIMIT.approve)) as ApproveRequest;
    const words = [r.secret, r.clientId, r.redirectUri, r.codeChallenge, r.resource];
    if (!words.every((w) => typeof w === 'string' && w.length > 0 && w.length < 2000) || r.secret.length < 43 || !redirectHost(r.redirectUri) || r.resource !== resource || !goodTools(r.tools))
      return json({ error: 'invalid_request' }, 400);
    const device = await deviceIdOf(r.secret);
    const relay = relayOf(env, device);
    const to = new URL(r.redirectUri);
    to.searchParams.set('code', await relay.approve(device, r));
    if (typeof r.state === 'string') to.searchParams.set('state', r.state);
    return json({ redirect: to.href });
  }

  if (pathname === '/connector/socket') {
    const device = searchParams.get('device') ?? '';
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket' || !DEVICE.test(device)) return json({ error: 'invalid_request' }, 400);
    if (request.headers.get('origin') !== origin) return json({ error: 'forbidden' }, 403);
    return (relayOf(env, device) as unknown as { fetch: (r: Request) => Promise<Response> }).fetch(request);
  }

  if (pathname === '/token' && post) {
    const form = Object.fromEntries(new URLSearchParams(await readBody(request, LIMIT.token)));
    if (form.grant_type !== 'authorization_code' && form.grant_type !== 'refresh_token') return json({ error: 'unsupported_grant_type' }, 400);
    const device = deviceOf(form.grant_type === 'refresh_token' ? form.refresh_token : form.code);
    const answer = device && form.client_id ? await relayOf(env, device).token(device, form) : null;
    return answer ? json(answer) : json({ error: 'invalid_grant' }, 400);
  }

  if (pathname === '/mcp') {
    const unauthorized = () => json({ error: 'invalid_token' }, 401, { 'www-authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"` });
    const token = /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
    const device = deviceOf(token);
    if (!token || !device) return unauthorized();
    if (!post) return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
    const message = JSON.parse(await readBody(request, LIMIT.mcp)) as RpcMessage;
    if (typeof message !== 'object' || message === null || Array.isArray(message)) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send one message at a time' } }, 400);
    const answer = await relayOf(env, device).mcp(token, message, origin);
    if (answer === undefined) return unauthorized();
    return answer === null ? json(null, 202) : json(answer);
  }

  if (/^\/(mcp|token|register|connector|authorize|\.well-known)(\/|$)/.test(pathname)) return json({ error: 'not_found' }, 404);
  return env.ASSETS.fetch(request);
}

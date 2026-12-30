import { describe, expect, it, vi } from 'vitest';
import { deviceIdOf, hash, randomSecret, redirectHost, type ApproveRequest } from '../src/connector/protocol';
import { accepts, approve, deviceOf, emptyState, exchangeCode, publicGrants, refresh } from './grants';
import { callerOf, readBody } from './index';
import { handleRpc, type McpHost } from './mcp';
import { Relay } from './relay';
import { goodTools } from './tools';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(protected ctx: unknown) {}
  },
}));

const redirectUri = 'https://claude.ai/api/mcp/auth_callback';
const now = 1_800_000_000_000;
const HOUR = 3_600_000;

async function allowed() {
  const [state, secret, verifier] = [emptyState(), randomSecret(), randomSecret()];
  const device = await deviceIdOf(secret);
  const request: ApproveRequest = { secret, clientId: 'c1', redirectUri, codeChallenge: await hash(verifier), resource: 'https://x/mcp', tools: [] };
  const code = await approve(state, device, request, now);
  return { state, device, exchange: { code, verifier, clientId: 'c1', redirectUri } };
}

describe('permission', () => {
  it('goes only to Claude or to this computer', () => {
    expect(redirectHost(redirectUri)).toBe('claude.ai');
    expect(redirectHost('http://localhost:4312/callback')).toBe('this computer');
    for (const bad of ['https://claude.ai.evil.com/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback?x=1', 'http://localhost.evil.com/callback', 'http://user@localhost/callback', 'https://localhost/callback', 'javascript:alert(1)', ''])
      expect(redirectHost(bad), bad).toBeNull();
  });

  it('exchanges a code once, and only with its proof', async () => {
    const a = await allowed();
    const tokens = (await exchangeCode(a.state, a.device, a.exchange, now))!;
    expect(deviceOf(tokens.access_token)).toBe(a.device);
    expect(await accepts(a.state, tokens.access_token, now)).toBe(true);
    expect(await accepts(a.state, tokens.access_token, now + HOUR)).toBe(false);
    expect(await accepts(a.state, tokens.refresh_token, now)).toBe(false);
    expect(await exchangeCode(a.state, a.device, a.exchange, now)).toBeNull();
    expect(JSON.stringify(a.state)).not.toContain(tokens.access_token);

    for (const wrong of [{ verifier: 'no' }, { clientId: 'c2' }, { redirectUri: 'http://localhost:1/callback' }, { resource: 'https://y/mcp' }]) {
      const b = await allowed();
      expect(await exchangeCode(b.state, b.device, { ...b.exchange, ...wrong }, now), JSON.stringify(wrong)).toBeNull();
      expect(await exchangeCode(b.state, b.device, b.exchange, now), 'a failed try uses the code up').toBeNull();
    }
    const late = await allowed();
    expect(await exchangeCode(late.state, late.device, late.exchange, now + HOUR)).toBeNull();
  });

  it('renews, and ends when an old token turns up again', async () => {
    const a = await allowed();
    const first = (await exchangeCode(a.state, a.device, a.exchange, now))!;
    const second = (await refresh(a.state, a.device, { token: first.refresh_token, clientId: 'c1' }, now + HOUR))!;
    expect(await accepts(a.state, second.access_token, now + HOUR)).toBe(true);
    // the answer got lost, so Claude asks again with the same token at once
    const again = await refresh(a.state, a.device, { token: first.refresh_token, clientId: 'c1' }, now + HOUR + 5000);
    expect(again).not.toBeNull();
    expect(await refresh(a.state, a.device, { token: again!.refresh_token, clientId: 'other' }, now + HOUR + 6000)).toBeNull();
    expect(publicGrants(a.state, now + HOUR)).toHaveLength(1);
    expect(await refresh(a.state, a.device, { token: first.refresh_token, clientId: 'c1' }, now + 2 * HOUR)).toBeNull();
    expect(publicGrants(a.state, now + 2 * HOUR)).toHaveLength(0);
    expect(await accepts(a.state, again!.access_token, now + HOUR + 7000)).toBe(false);
  });
});

describe('MCP', () => {
  const host: McpHost = {
    tools: async () => [{ name: 'read_project', description: 'd', inputSchema: { type: 'object' }, readOnly: true }],
    call: async (name, input) => ({ ok: true, text: `${name} ${JSON.stringify(input)}`, image: { type: 'image/jpeg', data: 'AA' } }),
  };
  const ask = (method: string, params = {}) => handleRpc({ jsonrpc: '2.0', id: 1, method, params }, host) as Promise<{ result: Record<string, never>; error?: { code: number } }>;
  it('answers what clients ask', async () => {
    expect((await ask('initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion).toBe('2025-06-18');
    expect((await ask('initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion).toBe('2025-11-25');
    expect((await ask('tools/list')).result.tools[0]).toMatchObject({ name: 'read_project', annotations: { readOnlyHint: true, destructiveHint: false } });
    expect((await ask('tools/call', { name: 'read_project', arguments: { a: 1 } })).result).toMatchObject({ isError: false, content: [{ text: 'read_project {"a":1}' }, { type: 'image' }] });
    expect((await ask('tools/call', { name: 'nope' })).error?.code).toBe(-32602);
    expect((await ask('nope')).error?.code).toBe(-32601);
    expect(await handleRpc({ jsonrpc: '2.0', method: 'notifications/initialized' }, host)).toBeNull();
  });
});

describe('the relay', () => {
  function relay() {
    const kept = new Map<string, string>();
    let alarm = 0;
    const storage = {
      get: async (key: string) => (kept.has(key) ? JSON.parse(kept.get(key)!) : undefined),
      put: async (entries: object) => Object.entries(entries).forEach(([k, v]) => kept.set(k, JSON.stringify(v))),
      deleteAll: async () => kept.clear(),
      setAlarm: async (at: number) => void (alarm = at),
    };
    const it = new Relay({ storage, getWebSockets: () => [], acceptWebSocket: () => {} } as never, {});
    return { it, kept, alarmAt: () => alarm };
  }
  async function opened() {
    const [r, secret, verifier] = [relay(), randomSecret(), randomSecret()];
    const device = await deviceIdOf(secret);
    const code = await r.it.approve(device, { secret, clientId: 'c1', redirectUri, codeChallenge: await hash(verifier), resource: 'https://x/mcp', tools: [] });
    const form = { grant_type: 'authorization_code', client_id: 'c1', code, code_verifier: verifier, redirect_uri: redirectUri };
    const renew = (token: string) => r.it.token(device, { grant_type: 'refresh_token', client_id: 'c1', refresh_token: token });
    return { ...r, device, form, renew };
  }

  it('stores nothing for strangers', async () => {
    const { it, kept } = relay();
    expect(await it.token('d', { grant_type: 'refresh_token', client_id: 'c', refresh_token: `${'a'.repeat(43)}.${'b'.repeat(43)}` })).toBeNull();
    expect(kept.size).toBe(0);
  });

  it('a failed try uses the only code up for good', async () => {
    const { it, device, form, kept } = await opened();
    expect(await it.token(device, { ...form, code_verifier: 'wrong' })).toBeNull();
    expect(await it.token(device, form)).toBeNull();
    expect(kept.size).toBe(0);
  });

  it('gives tokens once when a code comes twice at the same time', async () => {
    const { it, device, form } = await opened();
    const both = await Promise.all([it.token(device, form), it.token(device, form)]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });

  it('ends the permission when an old token turns up, however often it was renewed since', async () => {
    const { it, device, form, renew, kept } = await opened();
    const first = (await it.token(device, form))!;
    const second = (await renew(first.refresh_token))!;
    const third = (await renew(second.refresh_token))!;
    expect(await renew(first.refresh_token)).toBeNull();
    expect(await renew(third.refresh_token)).toBeNull();
    expect(await it.mcp(third.access_token, { jsonrpc: '2.0', id: 1, method: 'ping' }, '')).toBeUndefined();
    expect(kept.size).toBe(0);
  });

  it('forgets a browser once its last permission has run out', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const { it, kept, alarmAt } = await opened();
      expect(kept.size).toBeGreaterThan(0);
      vi.setSystemTime(alarmAt());
      await it.alarm();
      expect(kept.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('counts every message', async () => {
    const { it, device, form } = await opened();
    const { access_token } = (await it.token(device, form))!;
    const list = () => it.mcp(access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, '') as Promise<{ error?: object }>;
    for (let i = 0; i < 200; i++) expect((await list()).error).toBeUndefined();
    expect((await list()).error).toBeDefined();
  });
});

describe('what strangers send', () => {
  it('is read up to the limit only', async () => {
    let sent = 0;
    const endless = new ReadableStream({ pull: (c) => void (sent++, c.enqueue(new Uint8Array(1000))) });
    await expect(readBody(new Request('https://x/', { method: 'POST', body: endless, duplex: 'half' } as RequestInit), 5000)).rejects.toThrow(SyntaxError);
    expect(sent).toBeLessThan(20);
    expect(await readBody(new Request('https://x/', { method: 'POST', body: 'grün' }), 5)).toBe('grün');
  });

  it('is counted per household', () => {
    expect(callerOf('203.0.113.9')).toBe('203.0.113.9');
    expect(callerOf('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(callerOf('2001:db8::6')).toBe('2001:db8:0:0');
  });

  it('must be a list of tools, and the real one fits with room to spare', async () => {
    const { TOOLS } = await import('../src/assistant/tools');
    const real = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, readOnly: false }));
    expect(goodTools(real)).toBe(true);
    expect(JSON.stringify(real).length).toBeLessThan(120_000);
    for (const bad of [null, {}, [null], [{ name: 'a' }], Array(61).fill(real[0]), [{ ...real[0], description: 'x'.repeat(200_000) }]]) expect(goodTools(bad)).toBe(false);
  }, 30_000); // loads all tools
});

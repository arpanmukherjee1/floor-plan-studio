import { describe, expect, it } from 'vitest';
import { deviceIdOf, hash, randomSecret, redirectHost, type ApproveRequest } from '../src/connector/protocol';
import { accepts, approve, deviceOf, emptyState, exchangeCode, publicGrants, refresh } from './grants';
import { handleRpc, type McpHost } from './mcp';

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

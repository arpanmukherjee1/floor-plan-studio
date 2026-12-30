import { base64url, hash, randomSecret, redirectHost, type ApproveRequest, type Grant } from '../src/connector/protocol';

/**
 * Who may edit through one browser: OAuth 2.1 with PKCE for public clients. Pure logic on plain data; relay.ts stores it.
 * Codes and tokens are kept as hashes only. Each starts with the device id, which tells the relay which browser to ask.
 * A refresh token also names its permission, so an old one is recognised however often it was renewed since.
 */

export interface GrantState {
  codes: { hash: string; clientId: string; redirectUri: string; challenge: string; resource: string; expires: number }[];
  grants: StoredGrant[];
}
interface StoredGrant extends Grant {
  clientId: string;
  access: { hash: string; expires: number }[];
  refresh: { hash: string; expires: number };
  /** The refresh token before this one: valid a moment longer, in case the answer with the new one got lost. */
  previous?: { hash: string; until: number };
}

export interface TokenAnswer {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const CODE_LIFE = 5 * MINUTE;
const ACCESS_LIFE = 60 * MINUTE;
const REFRESH_LIFE = 90 * DAY;
const GRACE = MINUTE;
const MAX_GRANTS = 10;

export const emptyState = (): GrantState => ({ codes: [], grants: [] });

export const deviceOf = (token: string | null | undefined): string | null => /^([A-Za-z0-9_-]{43})\.(?:[A-Za-z0-9_-]{12}\.)?[A-Za-z0-9_-]{43}$/.exec(token ?? '')?.[1] ?? null;
const newToken = (device: string) => `${device}.${randomSecret()}`;

/** When the last code or permission runs out; 0 without any. */
export const lastExpiry = (state: GrantState): number => Math.max(0, ...state.codes.map((c) => c.expires), ...state.grants.map((g) => g.refresh.expires));

/** The person said yes: a code to be exchanged for tokens, once. */
export async function approve(state: GrantState, device: string, r: ApproveRequest, now: number): Promise<string> {
  const code = newToken(device);
  state.codes = state.codes.filter((c) => c.expires > now).slice(-9);
  state.codes.push({ hash: await hash(code), clientId: r.clientId, redirectUri: r.redirectUri, challenge: r.codeChallenge, resource: r.resource, expires: now + CODE_LIFE });
  return code;
}

export async function exchangeCode(
  state: GrantState,
  device: string,
  r: { code: string; verifier: string; clientId: string; redirectUri: string; resource?: string },
  now: number,
): Promise<TokenAnswer | null> {
  const wanted = await hash(r.code);
  const code = state.codes.find((c) => c.hash === wanted);
  if (!code) return null;
  state.codes = state.codes.filter((c) => c !== code); // once, whatever happens next
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(r.verifier))));
  if (code.expires <= now || challenge !== code.challenge || r.clientId !== code.clientId || r.redirectUri !== code.redirectUri) return null;
  if (r.resource && r.resource !== code.resource) return null;
  const grant: StoredGrant = { id: randomSecret().slice(0, 12), host: redirectHost(code.redirectUri)!, since: now, clientId: code.clientId, access: [], refresh: { hash: '', expires: 0 } };
  state.grants = [...state.grants.filter((g) => g.refresh.expires > now), grant].slice(-MAX_GRANTS);
  return issue(grant, device, now);
}

export async function refresh(state: GrantState, device: string, r: { token: string; clientId: string }, now: number): Promise<TokenAnswer | null> {
  const wanted = await hash(r.token);
  const grant = state.grants.find((g) => g.id === r.token.split('.')[1]);
  if (!grant || grant.clientId !== r.clientId) return null;
  const late = grant.refresh.hash !== wanted;
  if (late && !(grant.previous?.hash === wanted && grant.previous.until > now)) {
    // a used token turning up again: someone else may have it, so the whole permission ends
    state.grants = state.grants.filter((g) => g !== grant);
    return null;
  }
  if (grant.refresh.expires <= now) return null;
  if (!late) grant.previous = { hash: wanted, until: now + GRACE };
  return issue(grant, device, now);
}

async function issue(grant: StoredGrant, device: string, now: number): Promise<TokenAnswer> {
  const [access, next] = [newToken(device), `${device}.${grant.id}.${randomSecret()}`];
  grant.access = [...grant.access.filter((a) => a.expires > now).slice(-4), { hash: await hash(access), expires: now + ACCESS_LIFE }];
  grant.refresh = { hash: await hash(next), expires: now + REFRESH_LIFE };
  return { access_token: access, token_type: 'Bearer', expires_in: ACCESS_LIFE / 1000, refresh_token: next };
}

export async function accepts(state: GrantState, token: string, now: number): Promise<boolean> {
  const wanted = await hash(token);
  return state.grants.some((g) => g.access.some((a) => a.hash === wanted && a.expires > now));
}

export const publicGrants = (state: GrantState, now: number): Grant[] => state.grants.filter((g) => g.refresh.expires > now).map(({ id, host, since }) => ({ id, host, since }));

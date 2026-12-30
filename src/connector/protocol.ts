/** What the app and the relay (worker/) say to each other over the socket. Shared by both, so no imports from the app. */

export interface ToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
}

/** One Claude app that may edit. */
export interface Grant {
  id: string;
  /** Host that was sent the permission: claude.ai, or this computer for Claude Code. */
  host: string;
  since: number; // ms
}

export type FromApp =
  | { type: 'hello'; secret: string; tools: ToolInfo[] }
  /** This tab is the one the person is looking at. */
  | { type: 'front' }
  | { type: 'result'; id: string; ok: boolean; text: string; image?: { type: string; data: string } }
  | { type: 'revoke'; grant: string };

export type FromRelay =
  /** `pending`: allowed just now, Claude has yet to pick it up. */
  | { type: 'grants'; grants: Grant[]; pending: boolean }
  | { type: 'call'; id: string; tool: string; input: unknown }
  | { type: 'cancel'; id: string };

/** Asked for on the Allow page. */
export interface ApproveRequest {
  secret: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  resource: string;
  state?: string;
  tools: ToolInfo[];
}

/** Where a permission may be sent: Claude's own address, or a program on the person's computer (Claude Code). */
export function redirectHost(uri: string): 'claude.ai' | 'this computer' | null {
  if (uri === 'https://claude.ai/api/mcp/auth_callback') return 'claude.ai';
  try {
    const u = new URL(uri);
    const loopback = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    return loopback && u.pathname === '/callback' && !u.search && !u.hash && !u.username && !u.password ? 'this computer' : null;
  } catch {
    return null;
  }
}

/** A browser is known by the hash of its secret, so the relay can check one from the other without a list. */
export async function deviceIdOf(secret: string): Promise<string> {
  return hash(`device:${secret}`);
}

export async function hash(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));
}

export function randomSecret(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

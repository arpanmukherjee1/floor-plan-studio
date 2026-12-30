import { DurableObject } from 'cloudflare:workers';
import { deviceIdOf, type ApproveRequest, type FromApp, type FromRelay, type ToolInfo } from '../src/connector/protocol';
import { accepts, approve, emptyState, exchangeCode, lastExpiry, publicGrants, refresh, type GrantState, type TokenAnswer } from './grants';
import { handleRpc, type CallResult, type RpcMessage } from './mcp';
import { goodTools } from './tools';

/** What a tab's socket remembers while the relay sleeps. */
interface Tab {
  known: boolean;
  /** Last time the person looked at it. */
  front: number;
}

const news = (state: GrantState): FromRelay => ({ type: 'grants', grants: publicGrants(state, Date.now()), pending: state.codes.some((c) => c.expires > Date.now()) });

const ANSWER_WITHIN = 110_000; // ms
const MESSAGES_PER_MINUTE = 200;
const AT_ONCE = 8; // tool calls
const MAX_HELLO = 300_000; // characters
const MAX_RESULT = 12_000_000; // characters, a picture included
const MAX_TABS = 12;

/**
 * One per browser: keeps its permissions and passes Claude's tool calls to the open tab. Project data only passes
 * through; what is stored are hashes of tokens and the list of tools. Nothing is written for a browser that never allowed anything.
 */
export class Relay extends DurableObject {
  private waiting = new Map<string, (r: CallResult) => void>();
  private recent: number[] = [];

  private turn: Promise<unknown> = Promise.resolve();

  /** Changes to the permissions one after the other: hashing gives way to other requests between reading and writing. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(work);
    this.turn = mine.catch(() => {});
    return mine;
  }

  /** Writes the permissions, or forgets this browser when none is left. */
  private async save(state: GrantState, more: Record<string, unknown> = {}): Promise<void> {
    const until = lastExpiry(state);
    if (until <= Date.now()) return this.ctx.storage.deleteAll();
    await this.ctx.storage.put({ state, ...more });
    await this.ctx.storage.setAlarm(until + 1000);
  }

  /** The last permission may have run out meanwhile. */
  alarm = (): Promise<void> => this.inTurn(async () => this.save(await this.state()));

  private state = async (): Promise<GrantState> => (await this.ctx.storage.get<GrantState>('state')) ?? emptyState();

  approve(device: string, request: ApproveRequest): Promise<string> {
    return this.inTurn(async () => {
      const state = await this.state();
      const code = await approve(state, device, request, Date.now());
      await this.save(state, { device, tools: request.tools });
      return code;
    });
  }

  token(device: string, form: Record<string, string>): Promise<TokenAnswer | null> {
    return this.inTurn(() => this.newToken(device, form));
  }

  private async newToken(device: string, form: Record<string, string>): Promise<TokenAnswer | null> {
    const state = await this.state();
    if (!state.codes.length && !state.grants.length) return null; // nothing was ever allowed here
    const now = Date.now();
    const answer =
      form.grant_type === 'refresh_token'
        ? await refresh(state, device, { token: form.refresh_token, clientId: form.client_id }, now)
        : await exchangeCode(state, device, { code: form.code, verifier: form.code_verifier ?? '', clientId: form.client_id, redirectUri: form.redirect_uri, resource: form.resource }, now);
    await this.save(state); // also after a refusal, which may have used up a code or ended a permission
    this.tellGrants(state);
    return answer;
  }

  /** undefined = the token is not valid (any more). */
  async mcp(token: string, message: RpcMessage, appUrl: string): Promise<object | null | undefined> {
    if (!(await accepts(await this.state(), token, Date.now()))) return undefined;
    const now = Date.now();
    this.recent = this.recent.filter((t) => t > now - 60_000);
    if (this.recent.length >= MESSAGES_PER_MINUTE) return { jsonrpc: '2.0', id: message.id ?? null, error: { code: -32000, message: 'Too many calls in one minute. Wait a moment.' } };
    this.recent.push(now);
    return handleRpc(message, {
      tools: async () => (await this.ctx.storage.get<ToolInfo[]>('tools')) ?? [],
      call: (name, input) => this.call(name, input, appUrl),
    });
  }

  async fetch(): Promise<Response> {
    const pair = new WebSocketPair();
    const tabs = this.ctx.getWebSockets();
    if (tabs.length >= MAX_TABS) (tabs.find((t) => !(t.deserializeAttachment() as Tab).known) ?? tabs[0]).close(1013, 'Too many tabs');
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({ known: false, front: 0 } satisfies Tab);
    if (!(await this.ctx.storage.get('device'))) pair[1].close(4001, 'Not allowed'); // no permission was ever given from this browser
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(socket: WorkerSocket, data: string | ArrayBuffer): Promise<void> {
    const tab = socket.deserializeAttachment() as Tab;
    if ((typeof data === 'string' ? data.length : data.byteLength) > (tab.known ? MAX_RESULT : MAX_HELLO)) return socket.close(1009, 'Too large');
    let message: FromApp;
    try {
      message = JSON.parse(String(data)) as FromApp;
    } catch {
      return socket.close(1003, 'Not understood');
    }
    if (message.type === 'hello') {
      const device = await this.ctx.storage.get<string>('device');
      // the permission has ended, or it isn't this browser
      if (!device || typeof message.secret !== 'string' || (await deviceIdOf(message.secret)) !== device) return socket.close(4001, 'Not allowed');
      socket.serializeAttachment({ known: true, front: tab.front || 1 } satisfies Tab);
      if (goodTools(message.tools)) await this.ctx.storage.put({ tools: message.tools });
      return this.send(socket, news(await this.state()));
    }
    if (!tab.known) return socket.close(4001, 'Not allowed');
    if (message.type === 'front') socket.serializeAttachment({ known: true, front: Date.now() } satisfies Tab);
    else if (message.type === 'result') {
      this.waiting.get(message.id)?.({ ok: message.ok, text: String(message.text), image: message.image });
      this.waiting.delete(message.id);
    } else if (message.type === 'revoke') {
      const { grant } = message;
      await this.inTurn(async () => {
        const state = await this.state();
        state.grants = state.grants.filter((g) => g.id !== grant);
        await this.save(state);
        this.tellGrants(state);
      });
    }
  }

  webSocketClose(socket: WorkerSocket, code: number): void {
    try {
      socket.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      // already closed
    }
  }

  private send(socket: WorkerSocket, message: FromRelay): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      // the tab has just gone
    }
  }

  private tabs = () => this.ctx.getWebSockets().filter((s) => s.readyState === 1 && (s.deserializeAttachment() as Tab).known);

  private tellGrants(state: GrantState): void {
    for (const s of this.tabs()) this.send(s, news(state));
  }

  private async call(tool: string, input: unknown, appUrl: string): Promise<CallResult> {
    if (this.waiting.size >= AT_ONCE) return { ok: false, text: 'Too many calls at once. Wait for the others to finish.' };
    const front = (s: WorkerSocket) => (s.deserializeAttachment() as Tab).front;
    const tab = this.tabs().sort((a, b) => front(b) - front(a))[0];
    if (!tab) return { ok: false, text: `Floor Plan Studio is not open. Ask the person to open ${appUrl} in the browser where they allowed this connection, and to keep the tab open. Then try again.` };
    const id = crypto.randomUUID();
    return new Promise((done) => {
      const late = setTimeout(() => {
        this.waiting.delete(id);
        this.send(tab, { type: 'cancel', id });
        done({ ok: false, text: 'Floor Plan Studio did not answer in time. The tab may be asleep: ask the person to bring it to the front, then check with read_project what was done.' });
      }, ANSWER_WITHIN);
      this.waiting.set(id, (r) => {
        clearTimeout(late);
        done(r);
      });
      this.send(tab, { type: 'call', id, tool, input });
    });
  }
}

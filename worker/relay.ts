import { DurableObject } from 'cloudflare:workers';
import { deviceIdOf, type ApproveRequest, type FromApp, type FromRelay, type ToolInfo } from '../src/connector/protocol';
import { accepts, approve, emptyState, exchangeCode, publicGrants, refresh, type GrantState, type TokenAnswer } from './grants';
import { handleRpc, type CallResult, type RpcMessage } from './mcp';

/** What a tab's socket remembers while the relay sleeps. */
interface Tab {
  known: boolean;
  /** Last time the person looked at it. */
  front: number;
}

const news = (state: GrantState): FromRelay => ({ type: 'grants', grants: publicGrants(state, Date.now()), pending: state.codes.some((c) => c.expires > Date.now()) });

const ANSWER_WITHIN = 110_000; // ms
const CALLS_PER_MINUTE = 200;
const MAX_TABS = 12;

/**
 * One per browser: keeps its permissions and passes Claude's tool calls to the open tab. Project data only passes
 * through; what is stored are hashes of tokens and the list of tools. Nothing is written for a browser that never allowed anything.
 */
export class Relay extends DurableObject {
  private waiting = new Map<string, (r: CallResult) => void>();
  private recent: number[] = [];

  private state = async (): Promise<GrantState> => (await this.ctx.storage.get<GrantState>('state')) ?? emptyState();

  async approve(device: string, request: ApproveRequest): Promise<string> {
    const state = await this.state();
    const code = await approve(state, device, request, Date.now());
    await this.ctx.storage.put({ state, tools: request.tools });
    return code;
  }

  async token(device: string, form: Record<string, string>): Promise<TokenAnswer | null> {
    const state = await this.state();
    const now = Date.now();
    const answer =
      form.grant_type === 'refresh_token'
        ? await refresh(state, device, { token: form.refresh_token, clientId: form.client_id }, now)
        : await exchangeCode(state, device, { code: form.code, verifier: form.code_verifier ?? '', clientId: form.client_id, redirectUri: form.redirect_uri, resource: form.resource }, now);
    if (state.codes.length || state.grants.length) await this.ctx.storage.put({ state });
    this.tellGrants(state);
    return answer;
  }

  /** undefined = the token is not valid (any more). */
  async mcp(token: string, message: RpcMessage, appUrl: string): Promise<object | null | undefined> {
    if (!(await accepts(await this.state(), token, Date.now()))) return undefined;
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
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  async webSocketMessage(socket: WorkerSocket, data: string | ArrayBuffer): Promise<void> {
    const tab = socket.deserializeAttachment() as Tab;
    let message: FromApp;
    try {
      message = JSON.parse(String(data)) as FromApp;
    } catch {
      return socket.close(1003, 'Not understood');
    }
    if (message.type === 'hello') {
      const device = await this.ctx.storage.get<string>('device');
      // no permission was ever given from this browser, or it isn't this browser
      if (!device || typeof message.secret !== 'string' || (await deviceIdOf(message.secret)) !== device) return socket.close(4001, 'Not allowed');
      socket.serializeAttachment({ known: true, front: tab.front || 1 } satisfies Tab);
      if (Array.isArray(message.tools)) await this.ctx.storage.put({ tools: message.tools });
      return this.send(socket, news(await this.state()));
    }
    if (!tab.known) return socket.close(4001, 'Not allowed');
    if (message.type === 'front') socket.serializeAttachment({ known: true, front: Date.now() } satisfies Tab);
    else if (message.type === 'result') {
      this.waiting.get(message.id)?.({ ok: message.ok, text: String(message.text), image: message.image });
      this.waiting.delete(message.id);
    } else if (message.type === 'revoke') {
      const state = await this.state();
      const { grant } = message;
      state.grants = state.grants.filter((g) => g.id !== grant);
      await this.ctx.storage.put({ state });
      this.tellGrants(state);
      if (!state.grants.length && !state.codes.length) await this.ctx.storage.deleteAll();
    }
  }

  webSocketClose(socket: WorkerSocket, code: number): void {
    try {
      socket.close(code === 1005 || code === 1006 ? 1000 : code);
    } catch {
      // already closed
    }
  }

  async remember(device: string): Promise<void> {
    await this.ctx.storage.put({ device });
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
    const now = Date.now();
    this.recent = this.recent.filter((t) => t > now - 60_000);
    if (this.recent.length >= CALLS_PER_MINUTE) return { ok: false, text: 'Too many calls in one minute. Wait a moment.' };
    this.recent.push(now);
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

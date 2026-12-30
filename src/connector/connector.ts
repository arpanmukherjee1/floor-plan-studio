import { create } from 'zustand';
import type { HistoryStep } from '../state/historyStep';
import { deviceIdOf, randomSecret, type FromApp, type FromRelay, type Grant, type ToolInfo } from './protocol';

/**
 * Lets Claude's own apps work on the project in this browser: the relay on our server passes their tool calls to this tab.
 * Nothing is opened before the person has allowed it once on the Allow page (AllowPage.tsx).
 */

const KEY = 'floorplan-connector';
const NOT_ALLOWED = 4001; // see worker/relay.ts
const PAUSE = 60_000; // ms; calls further apart than this are separate undo steps

interface Saved {
  secret: string;
  allowed: boolean;
}

export const useConnector = create<{ state: 'off' | 'connecting' | 'on'; grants: Grant[]; working: string | null }>()(() => ({ state: 'off', grants: [], working: null }));

export const connectorUrl = () => `${window.location.origin}/mcp`;
/** The relay runs on the published site only. */
export const connectorAvailable = () => window.location.protocol === 'https:' || import.meta.env.VITE_CONNECTOR === '1';

function read(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return typeof saved?.secret === 'string' ? saved : null;
  } catch {
    return null;
  }
}

/** This browser's secret, made on first use. */
export function browserSecret(): string {
  const saved = read();
  if (saved) return saved.secret;
  const secret = randomSecret();
  localStorage.setItem(KEY, JSON.stringify({ secret, allowed: false } satisfies Saved));
  return secret;
}

/** Remembered, so every open tab connects (they hear of it through the storage event). */
export function markAllowed(allowed: boolean): void {
  localStorage.setItem(KEY, JSON.stringify({ secret: browserSecret(), allowed } satisfies Saved));
}

export async function toolInfos(): Promise<ToolInfo[]> {
  const { TOOLS } = await import('../assistant/tools');
  return TOOLS.map(({ name, description, inputSchema, readOnly }) => ({ name, description, inputSchema, readOnly: !!readOnly }));
}

let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
const running = new Map<string, AbortController>();
let step: HistoryStep = {};
let lastCall = 0;
/** One at a time: tools read what the one before them wrote. */
let queue: Promise<unknown> = Promise.resolve();

const tell = (message: FromApp) => socket?.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));

export function startConnector(): void {
  const sync = () => (read()?.allowed ? void connect() : disconnect());
  window.addEventListener('storage', (e) => e.key === KEY && sync());
  const front = () => {
    if (document.hidden) return;
    tell({ type: 'front' });
    if (!socket) {
      failures = 0;
      sync();
    }
  };
  window.addEventListener('focus', front);
  document.addEventListener('visibilitychange', front);
  window.addEventListener('online', front);
  sync();
}

async function connect(): Promise<void> {
  clearTimeout(retry);
  if (socket) return;
  const [device, tools] = await Promise.all([deviceIdOf(browserSecret()), toolInfos()]);
  if (socket) return;
  useConnector.setState({ state: 'connecting' });
  const ws = (socket = new WebSocket(`${window.location.origin.replace(/^http/, 'ws')}/connector/socket?device=${device}`));
  ws.onopen = () => {
    tell({ type: 'hello', secret: browserSecret(), tools });
    if (!document.hidden) tell({ type: 'front' });
  };
  ws.onmessage = ({ data }) => void onMessage(JSON.parse(String(data)) as FromRelay);
  ws.onclose = ({ code }) => {
    if (socket !== ws) return;
    if (code === NOT_ALLOWED) markAllowed(false); // disconnected meanwhile, from another tab or by Claude
    socket = null;
    for (const r of running.values()) r.abort();
    useConnector.setState({ state: read()?.allowed ? 'connecting' : 'off', working: null });
    if (read()?.allowed) retry = setTimeout(() => void connect(), Math.min(60_000, 1000 * 2 ** failures++) * (0.75 + Math.random() / 2));
  };
}

function disconnect(): void {
  clearTimeout(retry);
  const ws = socket;
  socket = null;
  ws?.close();
  useConnector.setState({ state: 'off', grants: [], working: null });
}

async function onMessage(message: FromRelay): Promise<void> {
  if (message.type === 'grants') {
    failures = 0;
    useConnector.setState({ state: 'on', grants: message.grants });
    if (!message.grants.length && !message.pending) {
      markAllowed(false);
      disconnect();
    }
  } else if (message.type === 'cancel') running.get(message.id)?.abort();
  else if (message.type === 'call') {
    const abort = new AbortController();
    running.set(message.id, abort);
    queue = queue.then(() => answer(message.id, message.tool, message.input, abort.signal)).finally(() => running.delete(message.id));
  }
}

async function answer(id: string, tool: string, input: unknown, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  useConnector.setState({ working: tool });
  try {
    if (Date.now() - lastCall > PAUSE) step = {};
    const { runTool } = await import('../assistant/tools');
    const out = await runTool(tool, input, step, signal);
    const image = out.ok && out.image ? { type: out.image.type, data: await base64(out.image) } : undefined;
    tell({ type: 'result', id, ok: out.ok, text: out.text, image });
  } catch {
    // stopped: nobody waits for an answer any more
  } finally {
    lastCall = Date.now();
    useConnector.setState({ working: null });
  }
}

const base64 = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(',')[1]);
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });

export const revoke = (grant: string) => tell({ type: 'revoke', grant });

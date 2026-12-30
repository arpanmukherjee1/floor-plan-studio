/** The few parts of the Workers runtime that are used here, so no type package has to be installed for them. */
declare module 'cloudflare:workers' {
  export abstract class DurableObject<Env = unknown> {
    constructor(ctx: DurableObjectState, env: Env);
    protected ctx: DurableObjectState;
    protected env: Env;
  }
}
interface DurableObjectState {
  storage: { get<T>(key: string): Promise<T | undefined>; put(entries: Record<string, unknown>): Promise<void>; deleteAll(): Promise<void>; setAlarm(at: number): Promise<void> };
  acceptWebSocket(socket: WorkerSocket): void;
  getWebSockets(): WorkerSocket[];
}
interface WorkerSocket extends WebSocket {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}
declare const WebSocketPair: new () => { 0: WebSocket; 1: WorkerSocket };
interface ResponseInit {
  webSocket?: WebSocket;
}

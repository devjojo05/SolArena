import type { ClientMessage, ServerMessage, ServerMessageOf, ServerMessageType } from '@solarena/sdk';

export type ConnStatus = 'connecting' | 'open' | 'closed';

type Handler<T extends ServerMessageType> = (m: ServerMessageOf<T>) => void;
type AnyHandler = (m: ServerMessage) => void;

export class GameClient {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<(m: never) => void>>();
  private anyHandlers = new Set<AnyHandler>();
  private statusHandlers = new Set<(s: ConnStatus) => void>();
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  status: ConnStatus = 'connecting';

  constructor(private readonly url: string) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close();
    this.ws = null;
  }

  private setStatus(s: ConnStatus): void {
    this.status = s;
    for (const h of this.statusHandlers) h(s);
  }

  private connect(): void {
    this.setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.setStatus('open');
    };
    ws.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      let m: ServerMessage;
      try {
        m = JSON.parse(ev.data) as ServerMessage;
      } catch {
        return;
      }
      if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      const set = this.handlers.get(m.t);
      if (set) for (const h of set) (h as AnyHandler)(m);
      for (const h of this.anyHandlers) h(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.setStatus('closed');
      this.scheduleReconnect();
    };
    ws.onerror = () => ws.close();
  }

  private scheduleReconnect(): void {
    if (this.stopped) return;
    const delay = Math.min(10_000, 500 * 2 ** this.retry++) + Math.random() * 300;
    this.timer = setTimeout(() => this.connect(), delay);
  }

  send(m: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(m));
    return true;
  }

  on<T extends ServerMessageType>(type: T, h: Handler<T>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(h as (m: never) => void);
    return () => set.delete(h as (m: never) => void);
  }

  onAny(h: AnyHandler): () => void {
    this.anyHandlers.add(h);
    return () => this.anyHandlers.delete(h);
  }

  onStatus(h: (s: ConnStatus) => void): () => void {
    this.statusHandlers.add(h);
    return () => this.statusHandlers.delete(h);
  }
}

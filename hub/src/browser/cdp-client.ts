/** Un evento CDP: `sessionId` dice de qué pestaña viene (sesiones planas, `flatten: true`). */
export type CdpEvent = { method: string; params: Record<string, unknown>; sessionId?: string };

/** Lo mínimo de CDP que usa el hub; los tests ponen uno falso. */
export interface Cdp {
  send<T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<T>;
  onEvent(fn: (e: CdpEvent) => void): void;
  onClose(fn: () => void): void;
  close(): void;
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

/** Cliente de Chrome DevTools Protocol sobre el WebSocket del navegador (solo 127.0.0.1). */
export class CdpClient implements Cdp {
  private nextId = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly listeners: ((e: CdpEvent) => void)[] = [];
  private readonly closers: (() => void)[] = [];

  private constructor(private readonly ws: WebSocket) {
    ws.onmessage = (m) => this.receive(String(m.data));
    ws.onclose = () => {
      for (const p of this.pending.values()) p.reject(new Error("CDP connection closed"));
      this.pending.clear();
      this.closers.forEach((fn) => fn());
    };
  }

  static connect(wsUrl: string): Promise<CdpClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.onopen = () => resolve(new CdpClient(ws));
      ws.onerror = () => reject(new Error(`Could not connect to ${wsUrl}`));
    });
  }

  send<T>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    const id = ++this.nextId;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  onEvent(fn: (e: CdpEvent) => void): void {
    this.listeners.push(fn);
  }

  onClose(fn: () => void): void {
    this.closers.push(fn);
  }

  close(): void {
    this.ws.close();
  }

  private receive(raw: string): void {
    const msg = JSON.parse(raw) as { id?: number; result?: unknown; error?: { message: string } } & Partial<CdpEvent>;
    if (msg.id !== undefined) {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) p?.reject(new Error(msg.error.message));
      else p?.resolve(msg.result ?? {});
    } else if (msg.method) {
      const e: CdpEvent = { method: msg.method, params: msg.params ?? {}, sessionId: msg.sessionId };
      this.listeners.forEach((fn) => fn(e));
    }
  }
}

import type { ClientMessageType, ClientPayload, HubEnvelope, HubMessageType, HubPayload } from "../protocol/index.ts";

type Listener = (msg: HubEnvelope) => void;

/**
 * Cliente mínimo del protocolo de Potion. Lo usan los tests, el smoke test y las herramientas de CLI.
 * La app Kotlin implementa lo mismo del otro lado (ver protocol/schema).
 */
export class HubClient {
  private nextId = 1;
  private readonly pending = new Map<string, { resolve: (r: unknown) => void; reject: (e: Error) => void }>();
  private readonly listeners = new Set<Listener>();
  readonly received: HubEnvelope[] = [];

  private constructor(private readonly ws: WebSocket) {
    ws.addEventListener("message", (ev) => this.onMessage(JSON.parse(String(ev.data)) as HubEnvelope));
  }

  static connect(url: string): Promise<HubClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.addEventListener("open", () => resolve(new HubClient(ws)), { once: true });
      ws.addEventListener("error", () => reject(new Error(`No pude conectar a ${url}`)), { once: true });
    });
  }

  request<T extends ClientMessageType>(type: T, payload: ClientPayload<T> | Record<string, unknown> = {}): Promise<unknown> {
    const id = String(this.nextId++);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ type, id, payload }));
    });
  }

  /**
   * Espera el primer mensaje de ese tipo que cumpla el predicado. Mira también los ya recibidos
   * a partir del índice `since` (por defecto, todos).
   */
  waitFor<T extends HubMessageType>(
    type: T,
    predicate: (p: HubPayload<T>) => boolean = () => true,
    timeoutMs = 10_000,
    since = 0,
  ): Promise<HubPayload<T>> {
    const match = (m: HubEnvelope) => m.type === type && predicate(m.payload as HubPayload<T>);
    const already = this.received.slice(since).find(match);
    if (already) return Promise.resolve(already.payload as HubPayload<T>);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(listener);
        reject(new Error(`timeout esperando ${type}`));
      }, timeoutMs);
      const listener: Listener = (m) => {
        if (!match(m)) return;
        clearTimeout(timer);
        this.listeners.delete(listener);
        resolve(m.payload as HubPayload<T>);
      };
      this.listeners.add(listener);
    });
  }

  onAny(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.ws.close();
  }

  private onMessage(msg: HubEnvelope): void {
    this.received.push(msg);
    if (msg.type === "ack" || msg.type === "error") {
      const p = msg.payload as { replyTo?: string; result?: unknown; code?: string; message?: string };
      const waiter = p.replyTo ? this.pending.get(p.replyTo) : undefined;
      if (waiter) {
        this.pending.delete(p.replyTo!);
        if (msg.type === "ack") waiter.resolve(p.result);
        else waiter.reject(Object.assign(new Error(p.message), { code: p.code }));
      }
    }
    for (const l of [...this.listeners]) l(msg);
  }
}

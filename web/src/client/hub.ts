// HubClient web: hello/lastSeq, correlación id/replyTo con timeout de 30 s,
// backoff exponencial con retryNow y presencia. Sin DOM: el socket se inyecta
// para poder probarlo con `bun test`. Habla el mismo WS que los clientes
// nativos (sobre { type, id, payload } → ack/error, eventos hub → app).
import type { ClientMessageType } from "../protocol/gen.ts";

export type OriginClient = "android" | "desktop";
export type ConnectionKind =
  | "unpaired"
  | "connecting"
  | "connected"
  | "disconnected"
  | "unauthorized";

export interface ConnectionStatus {
  kind: ConnectionKind;
  /** Intento actual (desde el 2º se muestra el aviso, como en gpui-shell estado 4). */
  attempt: number;
  /** Motivo en inglés tal cual lo da el fallo (p. ej. "connection refused"). */
  reason?: string;
  lastSeq?: number;
}

export interface SocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((e?: unknown) => void) | null;
  onmessage: ((e: { data: string }) => void) | null;
  onclose: ((e: { code?: number; reason?: string }) => void) | null;
  onerror: ((e?: unknown) => void) | null;
}

export interface HubClientOptions {
  url: string;
  token: string | null;
  lastSeq?: number;
  client?: OriginClient;
  createSocket?: (url: string) => SocketLike;
  baseDelayMs?: number;
  maxDelayMs?: number;
  helloTimeoutMs?: number;
  requestTimeoutMs?: number;
  onStatus?: (s: ConnectionStatus) => void;
}

const REQUEST_TIMEOUT_MS = 30_000;

let nextId = 1;
export function newId(): string {
  return `web-${Date.now().toString(36)}-${nextId++}`;
}

export class HubClient {
  private opts: HubClientOptions;
  private ws: SocketLike | null = null;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private pending = new Map<
    string,
    { ok: (v: unknown) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }
  >();
  private status: ConnectionStatus = { kind: "connecting", attempt: 1 };
  private closed = false;

  constructor(opts: HubClientOptions) {
    this.opts = { lastSeq: 0, client: "desktop", ...opts };
  }

  get current(): ConnectionStatus {
    return this.status;
  }

  connect(): void {
    this.closed = false;
    if (!this.opts.token) {
      this.set({ kind: "unpaired", attempt: 0 });
      return;
    }
    this.dial();
  }

  /** Reintento manual (botón retry_now): resetea el backoff y marca. */
  retryNow(): void {
    if (!this.opts.token) {
      this.set({ kind: "unpaired", attempt: 0 });
      return;
    }
    this.clearTimer();
    this.attempt = 0;
    // Cierra el socket en curso antes de marcar: sin esto su onclose huérfano
    // tumba la conexión nueva o quedan dos hellos en vuelo.
    this.dropSocket(1000, "retry");
    this.dial();
  }

  /** Avisa al hub si la ventana está en primer plano (foco Tauri / onResume WebView). */
  presence(foreground: boolean): void {
    if (this.status.kind !== "connected" || !this.ws) return;
    this.send({ type: "client.presence", id: newId(), payload: { foreground } });
  }

  request<T = unknown>(type: ClientMessageType, payload: unknown = {}): Promise<T> {
    const id = newId();
    return new Promise<T>((ok, fail) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        fail(new Error(`timeout esperando ack de ${type}`));
      }, this.opts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS);
      this.pending.set(id, { ok: ok as (v: unknown) => void, fail, timer });
      try {
        this.send({ type, id, payload });
      } catch (e) {
        this.pending.delete(id);
        clearTimeout(timer);
        fail(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  close(): void {
    this.closed = true;
    this.clearTimer();
    this.clearHelloTimer();
    this.dropSocket(1000, "bye");
  }

  /** Suelta el socket sin tocar el estado: los handlers huérfanos se ignoran por identidad. */
  private dropSocket(code?: number, reason?: string): void {
    const old = this.ws;
    this.ws = null;
    if (!old) return;
    old.onopen = old.onmessage = old.onclose = old.onerror = null;
    try {
      old.close(code, reason);
    } catch {
      /* socket de mentira en tests */
    }
  }

  private dial(): void {
    this.clearTimer();
    this.clearHelloTimer();
    this.attempt += 1;
    // El aviso sale desde el 2º intento (gpui-shell estado 2 vs 4).
    this.set({ kind: "connecting", attempt: this.attempt });
    const create =
      this.opts.createSocket ??
      ((url: string) => new WebSocket(url) as unknown as SocketLike);
    let ws: SocketLike;
    try {
      ws = create(this.opts.url);
    } catch (e) {
      this.onDrop(e instanceof Error ? e.message : String(e));
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return; // huérfano (retryNow/close en medio): ignorar
      this.send({
        type: "hello",
        id: newId(),
        payload: {
          token: this.opts.token,
          ...(this.opts.lastSeq ? { lastSeq: this.opts.lastSeq } : {}),
          ...(this.opts.client ? { client: this.opts.client } : {}),
        },
      });
      this.clearHelloTimer();
      this.helloTimer = setTimeout(() => {
        if (this.ws === ws) this.onDrop("hello timeout");
      }, this.opts.helloTimeoutMs ?? REQUEST_TIMEOUT_MS);
    };
    ws.onmessage = (e) => {
      if (this.ws !== ws) return; // huérfano: su welcome/ack no vale
      this.onMessage(e.data);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return; // huérfano: no tumba la conexión nueva
      // El cierre limpio tras unauthorized lo marca hello(); no reconectar ahí.
      if (this.status.kind === "unauthorized") return;
      this.onDrop(e?.reason || `connection closed (${e?.code ?? "?"})`);
    };
    ws.onerror = () => {
      /* el onclose que sigue trae el motivo */
    };
  }

  private onMessage(raw: string): void {
    let msg: any;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.type === "welcome") {
      this.clearHelloTimer();
      const lastSeq = typeof msg.payload?.lastSeq === "number" ? msg.payload.lastSeq : this.opts.lastSeq ?? 0;
      this.opts.lastSeq = lastSeq;
      this.attempt = 0;
      this.set({ kind: "connected", attempt: 0, lastSeq });
      return;
    }
    if (msg.type === "error" && msg.payload?.code === "unauthorized") {
      this.clearHelloTimer();
      this.set({ kind: "unauthorized", attempt: this.attempt });
      try {
        this.ws?.close(4003, "invalid token");
      } catch {
        /* da igual */
      }
      this.ws = null;
      this.rejectAll(new Error("Token rejected (unauthorized)"));
      return;
    }
    if (msg.type === "ack" || msg.type === "error") {
      const p = this.pending.get(msg.payload?.replyTo);
      if (!p) return;
      this.pending.delete(msg.payload.replyTo);
      clearTimeout(p.timer);
      if (msg.type === "ack") p.ok(msg.payload.result);
      else p.fail(new Error(`${msg.payload.code}: ${msg.payload.message}`));
      return;
    }
    // Eventos hub → app (session.event, board.changed…): Fase 1 los consumirá.
  }

  private onDrop(reason: string): void {
    this.clearHelloTimer();
    try {
      this.ws?.close();
    } catch {
      /* da igual */
    }
    this.ws = null;
    this.rejectAll(new Error(reason));
    if (this.closed) return;
    this.set({ kind: "disconnected", attempt: this.attempt, reason });
    const delay = Math.min(
      (this.opts.baseDelayMs ?? 1000) * 2 ** (this.attempt - 1),
      this.opts.maxDelayMs ?? 30_000,
    );
    this.clearTimer();
    this.timer = setTimeout(() => this.dial(), delay);
  }

  private send(env: { type: string; id: string; payload: unknown }): void {
    if (!this.ws) throw new Error("not connected");
    this.ws.send(JSON.stringify(env));
  }

  private set(s: ConnectionStatus): void {
    this.status = s;
    this.opts.onStatus?.(s);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private clearHelloTimer(): void {
    if (this.helloTimer) clearTimeout(this.helloTimer);
    this.helloTimer = null;
  }

  private rejectAll(e: Error): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.fail(e);
      this.pending.delete(id);
    }
  }
}

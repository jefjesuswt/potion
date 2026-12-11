// HubClient web: hello/lastSeq, id/replyTo con timeout, backoff+retryNow, presencia y eventos. Sin DOM: el socket se inyecta para `bun test`.
import type { ClientMessageType } from "../protocol/gen.ts";

export type OriginClient = "android" | "desktop";
export type ConnectionKind = "unpaired" | "connecting" | "connected" | "disconnected" | "unauthorized";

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

/** Evento hub → app tal cual llega por el WS. */
export interface HubEvent { type: string; payload?: unknown }

/** Lo último que trajo `welcome` (cuota del plan). */
export interface WelcomeInfo { quota?: { fiveHour?: { utilization: number }; sevenDay?: { utilization: number } } | null }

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
  /** Eventos hub → app (board.changed, session.status…): el tablero 1.4 se suscribe para la vista viva. */
  onEvent?: (type: string, payload: unknown) => void;
  /** `welcome.capabilities` (`voice`, `attachments`); ausente en hubs viejos. */
  onCapabilities?: (caps: string[]) => void;
}

const REQUEST_TIMEOUT_MS = 30_000;

// Envío diferido al `welcome` (carrera load-vs-hello en la primera carga).
type Waiter = { send: () => void; abort: (e: Error) => void };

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
  private pending = new Map<string, { ok: (v: unknown) => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  /** Peticiones encoladas esperando al `welcome` (carrera load-vs-hello). */
  private waiters = new Set<Waiter>();
  private status: ConnectionStatus = { kind: "connecting", attempt: 1 };
  private closed = false;
  private subs = new Set<(e: HubEvent) => void>();
  private caps: string[] = [];
  private capsLocked = false;
  private welcome: WelcomeInfo | null = null;

  constructor(opts: HubClientOptions) {
    this.opts = { lastSeq: 0, client: "desktop", ...opts };
  }

  get current(): ConnectionStatus {
    return this.status;
  }

  /** `welcome.capabilities`, último `welcome` y fijado manual (`?caps=` en tests). */
  get capabilities(): string[] {
    return this.caps;
  }
  get lastWelcome(): WelcomeInfo | null {
    return this.welcome;
  }
  /** Fija las capabilities a mano (`?caps=` en tests): el welcome ya no las pisa. */
  setCapabilities(caps: string[]): void {
    this.caps = caps;
    this.capsLocked = true;
  }

  get url(): string {
    return this.opts.url;
  }

  /** Cambia el token (emparejar/desemparejar) sin tocar el protocolo. */
  setToken(token: string | null): void {
    this.opts.token = token;
  }

  /** Escuchan varias pantallas; devuelve el desuscribir. */
  subscribe(fn: (e: HubEvent) => void): () => void {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }

  connect(): void {
    this.closed = false;
    if (!this.opts.token) {
      this.set({ kind: "unpaired", attempt: 0 });
      return;
    }
    this.dial();
  }

  /** Reintento manual (retry_now): resetea el backoff y marca. */
  retryNow(): void {
    if (!this.opts.token) {
      this.set({ kind: "unpaired", attempt: 0 });
      return;
    }
    this.clearTimer();
    this.attempt = 0;
    this.dropSocket(1000, "retry"); // sin esto su onclose huérfano tumba la conexión nueva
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
      const done = () => {
        this.pending.delete(id);
        this.waiters.delete(waiter);
        clearTimeout(timer);
      };
      const timer = setTimeout(() => (done(), fail(new Error(`timeout waiting for ack of ${type}`))), this.opts.requestTimeoutMs ?? REQUEST_TIMEOUT_MS);
      const sendNow = () => {
        this.waiters.delete(waiter);
        this.pending.set(id, { ok: ok as (v: unknown) => void, fail, timer });
        try {
          this.send({ type, id, payload });
        } catch (e) {
          done();
          fail(e instanceof Error ? e : new Error(String(e)));
        }
      };
      const waiter: Waiter = { send: sendNow, abort: (e) => (done(), fail(e)) };
      // Espera al `welcome`: sin esto la primera carga pierde contra el `hello`
      // y el hub rechaza la petición (1.4: /card/:id directa).
      if (this.status.kind === "connected") waiter.send();
      else if (this.status.kind === "unauthorized" || this.status.kind === "unpaired") waiter.abort(new Error(`not connected (${this.status.kind})`));
      else this.waiters.add(waiter);
    });
  }

  close(): void {
    this.closed = true;
    this.clearTimer();
    this.clearHelloTimer();
    this.dropSocket(1000, "bye");
    this.drain((w) => w.abort(new Error("connection closed")));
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
      const caps = Array.isArray(msg.payload?.capabilities) ? (msg.payload.capabilities as string[]) : [];
      if (!this.capsLocked) {
        this.caps = caps;
        this.opts.onCapabilities?.(caps);
      }
      this.welcome = { quota: (msg.payload?.quota as WelcomeInfo["quota"]) ?? null };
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
    // Eventos hub → app (session.event, session.status, board.changed…): al suscriptor único y a los varios del chat.
    this.opts.onEvent?.(msg.type, msg.payload);
    if (this.subs.size > 0) {
      const ev = { type: msg.type, payload: msg.payload };
      for (const fn of this.subs) fn(ev);
    }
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
    // El `welcome` suelta los requests encolados; sin red se abortan.
    if (s.kind === "connected" || s.kind === "unauthorized" || s.kind === "unpaired") {
      this.drain(s.kind === "connected" ? (w) => w.send() : (w) => w.abort(new Error(`not connected (${s.kind})`)));
    }
  }

  /** Vacía la espera del `welcome`: al conectar salen, sin red se abortan. */
  private drain(each: (w: Waiter) => void): void {
    const waiters = [...this.waiters];
    this.waiters.clear();
    for (const w of waiters) each(w);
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

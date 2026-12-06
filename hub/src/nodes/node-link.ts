import type { HubBus } from "../hub-events.ts";
import { MainToNodeFrame, NODE_BUS_EVENTS, type NodeToMainFrame } from "../protocol/node-channel.ts";
import { TurnOrigin } from "../protocol/turn-origin.ts";
import type { CommandContext } from "../api/router.ts";
import { DomainError } from "../shared/domain-error.ts";

const DEFAULT_HEARTBEAT_MS = 15_000;
const DEFAULT_INITIAL_RECONNECT_MS = 1_000;
const DEFAULT_MAX_RECONNECT_MS = 30_000;

/**
 * Lista blanca de tipos aceptados en `node.call` (fase 2, docs/decisions/0046).
 * Nada de `personas.*`, `card.*`, `routines.*`, `github.*` ni `terminal.*`: se rechazan con `forbidden`.
 */
export const NODE_ALLOWED_CALLS: ReadonlySet<string> = new Set([
  "loose.runtimes",
  "loose.list",
  "loose.history",
  "loose.continue",
  "session.start",
  "session.send",
  "session.interrupt",
  "session.stop",
  "session.configure",
  "session.changes",
  "session.diff",
  "session.connectors",
  "session.crew",
  "fs.list",
  "fs.files",
  "fs.health",
  "runtime.commands",
  "permission.respond",
  "questions.list",
  "questions.answer",
  "hub.selfUpdate",
]);

export type NodeLinkDeps = {
  /** URL WebSocket del canal `/node` del hub principal. */
  url: string;
  token: string;
  name: string;
  version: string;
  /** Commit del binario del nodo (0050). */
  commit?: string;
  runtimes: () => string[];
  dispatch: (type: string, payload: unknown, ctx?: CommandContext) => Promise<unknown>;
  bus: HubBus;
  heartbeatMs?: number;
  initialReconnectMs?: number;
  maxReconnectMs?: number;
  createWebSocket?: (url: string) => WebSocket;
};

/**
 * Cliente de conexión en modo nodo: abre y mantiene el WebSocket hacia `/node` del principal,
 * manda latidos, reenvía los eventos del bus del nodo y despacha `node.call` en el Router local.
 */
export class NodeLink {
  private readonly heartbeatMs: number;
  private readonly initialReconnectMs: number;
  private readonly maxReconnectMs: number;
  private readonly createWebSocket: (url: string) => WebSocket;
  private ws: WebSocket | null = null;
  private welcomed = false;
  private stopped = false;
  private reconnectDelayMs: number;
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private unsubscribers: (() => void)[] = [];

  constructor(private readonly d: NodeLinkDeps) {
    this.heartbeatMs = d.heartbeatMs ?? DEFAULT_HEARTBEAT_MS;
    this.initialReconnectMs = d.initialReconnectMs ?? DEFAULT_INITIAL_RECONNECT_MS;
    this.maxReconnectMs = d.maxReconnectMs ?? DEFAULT_MAX_RECONNECT_MS;
    this.reconnectDelayMs = this.initialReconnectMs;
    this.createWebSocket = d.createWebSocket ?? ((url) => new WebSocket(url));
  }

  start(): void {
    this.stopped = false;
    this.unsubscribers = NODE_BUS_EVENTS.map((type) =>
      this.d.bus.on(type, (payload) => {
        if (!this.welcomed) return;
        this.send({ type: "node.bus", payload: { type, payload } });
      }),
    );
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.heartbeatTimer);
    clearTimeout(this.reconnectTimer);
    this.heartbeatTimer = undefined;
    this.reconnectTimer = undefined;
    for (const off of this.unsubscribers) off();
    this.unsubscribers = [];
    this.welcomed = false;
    const ws = this.ws;
    this.ws = null;
    try {
      ws?.close(1000, "node stopping");
    } catch {
      // ignorar
    }
  }

  private connect(): void {
    if (this.stopped) return;
    let ws: WebSocket;
    try {
      ws = this.createWebSocket(this.d.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.addEventListener("open", () => {
      if (this.ws !== ws || this.stopped) return;
      this.send({
        type: "node.hello",
        payload: {
          token: this.d.token,
          name: this.d.name,
          version: this.d.version,
          commit: this.d.commit,
          runtimes: this.d.runtimes(),
        },
      });
    });
    ws.addEventListener("message", (ev) => {
      if (this.ws !== ws || this.stopped) return;
      void this.onMessage(typeof ev.data === "string" ? ev.data : String(ev.data));
    });
    ws.addEventListener("close", (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.welcomed = false;
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
      if (this.stopped) return;
      if (ev.code === 4003) {
        console.error(`[node] Connection rejected by main hub (4003): token invalid or revoked.`);
        return;
      }
      this.scheduleReconnect();
    });
    ws.addEventListener("error", () => {
      // El evento `close` llega a continuación y programa la reconexión.
    });
  }

  private async onMessage(raw: string): Promise<void> {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return;
    }
    const parsed = MainToNodeFrame.safeParse(json);
    if (!parsed.success) return;
    const frame = parsed.data;
    if (frame.type === "node.welcome") {
      this.welcomed = true;
      this.reconnectDelayMs = this.initialReconnectMs;
      this.startHeartbeat();
      return;
    }
    if (frame.type === "node.call") {
      await this.handleCall(frame.payload.id, frame.payload.type, frame.payload.payload);
    }
  }

  private async handleCall(id: string, type: string, payload: unknown): Promise<void> {
    if (!NODE_ALLOWED_CALLS.has(type)) {
      this.send({
        type: "node.result",
        payload: { replyTo: id, error: { code: "forbidden", message: `Message type "${type}" is not allowed on a node.` } },
      });
      return;
    }
    try {
      const { ctx, body } = trustedNodeCall(payload);
      const result = await this.d.dispatch(type, body, ctx);
      this.send({ type: "node.result", payload: { replyTo: id, result } });
    } catch (err) {
      const error =
        err instanceof DomainError
          ? { code: err.code, message: err.message }
          : { code: "internal" as const, message: "Internal error on node." };
      this.send({ type: "node.result", payload: { replyTo: id, error } });
    }
  }

  private startHeartbeat(): void {
    clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (this.welcomed) this.send({ type: "node.ping", payload: {} });
    }, this.heartbeatMs);
    this.heartbeatTimer.unref?.();
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, this.maxReconnectMs);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private send(frame: NodeToMainFrame): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(frame));
    } catch {
      // el cierre del socket reconecta
    }
  }
}

const NODE_ACTOR: CommandContext["actor"] = { kind: "human" };

/**
 * El `node.call` llega por el canal autenticado del nodo, así que su `origin` es de confianza:
 * va al contexto y se quita del payload para que el handler tenga una sola fuente.
 * Sin `origin` (principal viejo) no hay línea: degradación, no error.
 */
function trustedNodeCall(payload: unknown): { ctx: CommandContext | undefined; body: unknown } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return { ctx: undefined, body: payload };
  const { origin, ...body } = payload as Record<string, unknown>;
  if (origin === undefined) return { ctx: undefined, body };
  const checked = TurnOrigin.safeParse(origin);
  if (!checked.success) return { ctx: undefined, body };
  return { ctx: { actor: NODE_ACTOR, origin: checked.data }, body };
}

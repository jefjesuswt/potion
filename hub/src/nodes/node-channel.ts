import type { HubBus } from "../hub-events.ts";
import { PROTOCOL_VERSION, type NodeSummary } from "../protocol/index.ts";
import { NodeToMainFrame, type MainToNodeFrame, type NodeBusEventType } from "../protocol/node-channel.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { NodeRepository } from "./node-repository.ts";

const DEFAULT_HELLO_TIMEOUT_MS = 5_000;
const DEFAULT_OFFLINE_AFTER_MS = 45_000;
const DEFAULT_HEARTBEAT_CHECK_MS = 5_000;
const DEFAULT_CALL_TIMEOUT_MS = 60_000;

/** Subconjunto mínimo de ServerWebSocket que usa el canal `/node`. */
export type NodeSocket = {
  send(data: string): unknown;
  close(code?: number, reason?: string): void;
};

type SocketState = { nodeId?: string; helloTimer?: ReturnType<typeof setTimeout> };
type OnlineNode = { ws: NodeSocket; name: string; lastHeartbeatAt: number };
type PendingCall = {
  nodeId: string;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export type NodeChannelDeps = {
  repo: NodeRepository;
  bus: HubBus;
  onBusEvent: (nodeId: string, nodeName: string, type: NodeBusEventType, payload: unknown) => void;
  helloTimeoutMs?: number;
  offlineAfterMs?: number;
  heartbeatCheckMs?: number;
  callTimeoutMs?: number;
  now?: () => number;
};

/**
 * Servidor del canal WebSocket `/node` en el hub principal: autentica tokens de nodo,
 * vigila latidos (presencia online/offline), despacha `node.call` con timeout y recibe `node.bus`.
 */
export class NodeChannel {
  private readonly sockets = new Map<NodeSocket, SocketState>();
  private readonly online = new Map<string, OnlineNode>();
  private readonly pending = new Map<string, PendingCall>();
  private readonly now: () => number;
  private readonly helloTimeoutMs: number;
  private readonly offlineAfterMs: number;
  private readonly callTimeoutMs: number;
  private readonly sweepTimer: ReturnType<typeof setInterval>;
  private nextCallId = 1;

  constructor(private readonly d: NodeChannelDeps) {
    this.now = d.now ?? Date.now;
    this.helloTimeoutMs = d.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS;
    this.offlineAfterMs = d.offlineAfterMs ?? DEFAULT_OFFLINE_AFTER_MS;
    this.callTimeoutMs = d.callTimeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
    const checkMs = d.heartbeatCheckMs ?? DEFAULT_HEARTBEAT_CHECK_MS;
    this.sweepTimer = setInterval(() => this.sweepStale(), checkMs);
    this.sweepTimer.unref?.();
  }

  open(ws: NodeSocket): void {
    const helloTimer = setTimeout(() => ws.close(4001, "node.hello required"), this.helloTimeoutMs);
    this.sockets.set(ws, { helloTimer });
  }

  message(ws: NodeSocket, raw: string): void {
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      ws.close(4002, "invalid json");
      return;
    }
    const parsed = NodeToMainFrame.safeParse(json);
    if (!parsed.success) {
      ws.close(4002, "invalid frame");
      return;
    }
    const frame = parsed.data;
    const state = this.sockets.get(ws);
    if (!state) return;

    if (frame.type === "node.hello") {
      this.handleHello(ws, state, frame.payload);
      return;
    }
    if (!state.nodeId) {
      ws.close(4001, "node.hello required");
      return;
    }
    const conn = this.online.get(state.nodeId);
    if (!conn || conn.ws !== ws) return;

    if (frame.type === "node.ping") {
      const t = this.now();
      conn.lastHeartbeatAt = t;
      this.d.repo.touch(state.nodeId, t);
      this.sendFrame(ws, { type: "node.pong", payload: {} });
    } else if (frame.type === "node.result") {
      this.handleResult(state.nodeId, frame.payload);
    } else if (frame.type === "node.bus") {
      this.d.onBusEvent(state.nodeId, conn.name, frame.payload.type, frame.payload.payload);
    }
  }

  closeSocket(ws: NodeSocket): void {
    const state = this.sockets.get(ws);
    if (!state) return;
    clearTimeout(state.helloTimer);
    this.sockets.delete(ws);
    if (!state.nodeId) return;
    const current = this.online.get(state.nodeId);
    if (current?.ws !== ws) return;
    this.markOffline(state.nodeId, current.name);
  }

  /** Envía una petición de cliente (`node.call`) al nodo y espera `node.result` (máx. 60 s). */
  call(nodeId: string, type: string, payload: unknown, timeoutMs = this.callTimeoutMs): Promise<unknown> {
    const conn = this.online.get(nodeId);
    if (!conn) {
      const name = this.d.repo.get(nodeId)?.name ?? nodeId;
      return Promise.reject(offlineError(name));
    }
    const id = `nc-${this.nextCallId++}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new DomainError("node_timeout", `Node "${conn.name}" timed out handling ${type}.`));
      }, timeoutMs);
      this.pending.set(id, { nodeId, resolve, reject, timer });
      try {
        this.sendFrame(conn.ws, { type: "node.call", payload: { id, type, payload } });
      } catch {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(offlineError(conn.name));
      }
    });
  }

  /** Cierra la conexión de un nodo (p. ej. tras `node.remove`) y falla sus llamadas en curso. */
  disconnectNode(nodeId: string, code = 4003, reason = "node removed"): void {
    const current = this.online.get(nodeId);
    if (!current) return;
    this.online.delete(nodeId);
    this.rejectPending(nodeId, offlineError(current.name));
    try {
      current.ws.close(code, reason);
    } catch {
      // el socket ya estaba cerrado
    }
  }

  isOnline(nodeId: string): boolean {
    return this.online.has(nodeId);
  }

  onlineNodes(): { id: string; name: string }[] {
    return [...this.online.entries()].map(([id, c]) => ({ id, name: c.name }));
  }

  nodeName(nodeId: string): string | undefined {
    return this.online.get(nodeId)?.name ?? this.d.repo.get(nodeId)?.name;
  }

  listSummaries(): NodeSummary[] {
    return this.d.repo.list().map((n) => ({
      id: n.id,
      name: n.name,
      online: this.online.has(n.id),
      lastSeenAt: n.lastSeenAt,
      ...(n.version ? { version: n.version } : {}),
      runtimes: n.runtimes,
    }));
  }

  emitChanged(): void {
    this.d.bus.emit("nodes.changed", this.listSummaries());
  }

  close(): void {
    clearInterval(this.sweepTimer);
    for (const [id, conn] of [...this.online.entries()]) {
      this.online.delete(id);
      this.rejectPending(id, offlineError(conn.name));
      try {
        conn.ws.close(1001, "hub shutting down");
      } catch {
        // ignorar
      }
    }
    for (const state of this.sockets.values()) clearTimeout(state.helloTimer);
    this.sockets.clear();
  }

  private handleHello(ws: NodeSocket, state: SocketState, payload: { token: string; name: string; version?: string; runtimes: string[] }): void {
    const node = this.d.repo.authenticate(payload.token);
    if (!node) {
      ws.close(4003, "invalid node token");
      return;
    }
    clearTimeout(state.helloTimer);
    state.nodeId = node.id;
    const prev = this.online.get(node.id);
    if (prev && prev.ws !== ws) {
      this.rejectPending(node.id, offlineError(prev.name));
      try {
        prev.ws.close(4000, "replaced by new connection");
      } catch {
        // ignorar
      }
    }
    const now = this.now();
    const updated = this.d.repo.recordHello(node.id, { name: payload.name, version: payload.version, runtimes: payload.runtimes, now });
    const name = updated?.name ?? payload.name;
    this.online.set(node.id, { ws, name, lastHeartbeatAt: now });
    this.sendFrame(ws, { type: "node.welcome", payload: { nodeId: node.id, hubVersion: PROTOCOL_VERSION } });
    this.emitChanged();
  }

  private handleResult(nodeId: string, payload: { replyTo: string; result?: unknown; error?: { code: DomainError["code"]; message: string } }): void {
    const p = this.pending.get(payload.replyTo);
    if (!p || p.nodeId !== nodeId) return;
    clearTimeout(p.timer);
    this.pending.delete(payload.replyTo);
    if (payload.error) p.reject(new DomainError(payload.error.code, payload.error.message));
    else p.resolve(payload.result);
  }

  private sweepStale(): void {
    const now = this.now();
    for (const [nodeId, conn] of [...this.online.entries()]) {
      if (now - conn.lastHeartbeatAt > this.offlineAfterMs) {
        this.markOffline(nodeId, conn.name);
        try {
          conn.ws.close(4008, "heartbeat timeout");
        } catch {
          // ignorar
        }
      }
    }
  }

  private markOffline(nodeId: string, name: string): void {
    this.online.delete(nodeId);
    this.rejectPending(nodeId, offlineError(name));
    this.emitChanged();
  }

  private rejectPending(nodeId: string, err: Error): void {
    for (const [id, p] of [...this.pending.entries()]) {
      if (p.nodeId !== nodeId) continue;
      clearTimeout(p.timer);
      this.pending.delete(id);
      p.reject(err);
    }
  }

  private sendFrame(ws: NodeSocket, frame: MainToNodeFrame): void {
    ws.send(JSON.stringify(frame));
  }
}

export function offlineError(name: string): DomainError {
  return new DomainError("node_offline", `${name} is offline. The conversation continues when it reconnects.`);
}

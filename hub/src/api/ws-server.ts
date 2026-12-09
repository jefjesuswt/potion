import type { Server, ServerWebSocket } from "bun";
import { ClientEnvelope, ClientMessages, PROTOCOL_VERSION, type ErrorCode } from "../protocol/index.ts";
import { version as POTION_VERSION } from "../../package.json";
import { BUILD } from "../deploy/build-info.ts";
import type { HubBus } from "../hub-events.ts";
import type { NodeChannel } from "../nodes/node-channel.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { QuotaMeter } from "../quota/quota-meter.ts";
import type { EventRepository } from "../store/event-repository.ts";
import { DomainError } from "../shared/domain-error.ts";
import { broadcastBus } from "./bus-broadcaster.ts";
import { envelope } from "./envelope.ts";
import { ApiError, HUMAN_CONTEXT, type CommandContext, type Router } from "./router.ts";
import type { TokenStore } from "./token-store.ts";
import type { HttpRoute } from "./http-route.ts";
import type { Presence } from "./presence.ts";

const TOPIC = "clients";
const DEFAULT_HELLO_TIMEOUT_MS = 5_000;
const REPLAY_LIMIT = 2_000;

type ConnData =
  | { channel: "client"; authed: boolean; helloTimer?: ReturnType<typeof setTimeout> }
  | { channel: "node" };

export type WsServerDeps = {
  router: Pick<Router, "dispatch">;
  tokens: TokenStore;
  bus: HubBus;
  events: EventRepository;
  permissions: Pick<PermissionBroker, "list">;
  quota: QuotaMeter;
  presence: Presence;
  /** Canal WebSocket `/node` para nodos emparejados (solo en el hub principal). */
  nodeChannel?: Pick<NodeChannel, "open" | "message" | "closeSocket">;
  /** Rutas HTTP extra (p. ej. los botones de las notificaciones push). */
  routes?: HttpRoute[];
  /** La web única (docs/web-migration.md §1.2): fallback tras las rutas, sin tocar `/ws` ni las API. */
  web?: (req: Request) => Response | Promise<Response | null> | null;
  /** Plazo para recibir hello antes de cerrar con 4001. */
  helloTimeoutMs?: number;
};

/**
 * Servidor WebSocket. Responsabilidades: autenticar (hello), hacer el replay al reconectar,
 * pasar las peticiones al router y emitir eventos. La lógica de negocio vive en los servicios.
 */
export function startWsServer(deps: WsServerDeps, host: string, port: number): Server<ConnData> {
  const server = Bun.serve<ConnData>({
    hostname: host,
    port,
    async fetch(req, srv) {
      const { pathname } = new URL(req.url, "http://localhost");
      if (pathname === "/health") return new Response("ok");
      if (pathname === "/ws" && srv.upgrade(req, { data: { channel: "client", authed: false } })) return undefined;
      if (pathname === "/node" && deps.nodeChannel && srv.upgrade(req, { data: { channel: "node" } })) return undefined;
      const route = deps.routes?.find((r) => r.method === req.method && (r.path === pathname || (r.prefix && pathname.startsWith(`${r.path}/`))));
      if (route) return route.handle(req);
      if (deps.web) return (await deps.web(req)) ?? new Response("Not found", { status: 404 });
      return new Response("Not found", { status: 404 });
    },
    websocket: {
      open(ws) {
        if (ws.data.channel === "node") return deps.nodeChannel?.open(ws);
        ws.data.helloTimer = setTimeout(() => ws.close(4001, "hello requerido"), deps.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS);
      },
      async message(ws, raw) {
        const text = typeof raw === "string" ? raw : raw.toString();
        if (ws.data.channel === "node") return deps.nodeChannel?.message(ws, text);
        await handleMessage(deps, ws, text);
      },
      close(ws) {
        if (ws.data.channel === "node") return deps.nodeChannel?.closeSocket(ws);
        clearTimeout(ws.data.helloTimer);
        deps.presence.remove(ws);
      },
    },
  });
  broadcastBus(deps.bus, (msg) => server.publish(TOPIC, msg));
  return server;
}

type ClientConnData = Extract<ConnData, { channel: "client" }>;

async function handleMessage(deps: WsServerDeps, ws: ServerWebSocket<ConnData>, raw: string): Promise<void> {
  const data = ws.data as ClientConnData;
  let id: string | undefined;
  try {
    const env = ClientEnvelope.parse(JSON.parse(raw));
    id = env.id;
    if (env.type === "hello") return hello(deps, ws, data, env.id, env.payload);
    if (!data.authed) throw new ApiError("unauthorized", "Send hello with the token first.");
    if (env.type === "client.presence") return presence(deps, ws, env.id, env.payload);
    const origin = deps.presence.originOf(ws);
    const ctx: CommandContext = origin ? { actor: { kind: "human" }, origin } : HUMAN_CONTEXT;
    const result = await deps.router.dispatch(env.type, stripClientOrigin(env.type, env.payload), ctx);
    ws.send(envelope("ack", { replyTo: env.id, result }));
  } catch (err) {
    ws.send(envelope("error", { replyTo: id, ...toError(err) }));
  }
}

function hello(deps: WsServerDeps, ws: ServerWebSocket<ConnData>, data: ClientConnData, id: string, payload: unknown): void {
  if (data.authed) {
    ws.send(envelope("error", { replyTo: id, code: "already_authenticated", message: "This connection already sent hello." }));
    return;
  }
  const p = ClientMessages.hello.safeParse(payload);
  if (!p.success || !deps.tokens.verify(p.data.token)) {
    ws.send(envelope("error", { replyTo: id, code: "unauthorized", message: "Invalid token." }));
    ws.close(4003, "invalid token");
    return;
  }
  clearTimeout(data.helloTimer);
  data.authed = true;
  deps.presence.set(ws, true, p.data.client);
  ws.send(
    envelope("welcome", {
      hubVersion: PROTOCOL_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      capabilities: ["voice", "attachments"],
      potionVersion: POTION_VERSION,
      potionCommit: BUILD.commit,
      lastSeq: deps.events.lastSeq(),
      quota: deps.quota.current(),
    }),
  );
  // Replay de lo que la app se perdió, y luego los permisos que siguen pendientes.
  for (const e of deps.events.after(p.data.lastSeq ?? deps.events.lastSeq(), REPLAY_LIMIT)) {
    ws.send(envelope("session.event", { seq: e.seq, sessionId: e.sessionId, ts: e.ts, event: e.event }));
  }
  for (const req of deps.permissions.list()) ws.send(envelope("permission.requested", req));
  ws.subscribe(TOPIC);
  ws.send(envelope("ack", { replyTo: id, result: null }));
}

/** La app avisa si pasa a segundo plano: entonces el hub manda push. Es estado de la conexión, no del router. */
function presence(deps: WsServerDeps, ws: ServerWebSocket<ConnData>, id: string, payload: unknown): void {
  const p = ClientMessages["client.presence"].parse(payload);
  deps.presence.set(ws, p.foreground);
  ws.send(envelope("ack", { replyTo: id, result: null }));
}

/** El `origin` no es un campo de cliente: si lo manda, el borde lo reemplaza con el de su conexión. */
const ORIGIN_STRIPPED: ReadonlySet<string> = new Set(["session.start", "session.send", "session.interrupt"]);

function stripClientOrigin(type: string, payload: unknown): unknown {
  if (!ORIGIN_STRIPPED.has(type) || !payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
  if (!("origin" in payload)) return payload;
  const { origin: _ignored, ...rest } = payload as Record<string, unknown>;
  return rest;
}

function toError(err: unknown): { code: ErrorCode; message: string } {
  if (err instanceof DomainError) return { code: err.code, message: err.message };
  if (err instanceof SyntaxError) return { code: "bad_json", message: "Invalid JSON." };
  if (err && typeof err === "object" && "issues" in err) return { code: "bad_envelope", message: "Invalid envelope: { type, id, payload }." };
  console.error("[ws] error inesperado", err);
  return { code: "internal", message: "Error interno del hub." };
}

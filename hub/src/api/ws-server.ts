import type { Server, ServerWebSocket } from "bun";
import { ClientEnvelope, ClientMessages, PROTOCOL_VERSION } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { QuotaMeter } from "../quota/quota-meter.ts";
import type { EventRepository } from "../store/event-repository.ts";
import { SessionError } from "../sessions/session-service.ts";
import { broadcastBus } from "./bus-broadcaster.ts";
import { envelope } from "./envelope.ts";
import { ApiError, type Router } from "./router.ts";
import type { TokenStore } from "./token-store.ts";

const TOPIC = "clients";
const HELLO_TIMEOUT_MS = 5_000;
const REPLAY_LIMIT = 2_000;

type ConnData = { authed: boolean; helloTimer?: ReturnType<typeof setTimeout> };

export type WsServerDeps = {
  router: Router;
  tokens: TokenStore;
  bus: HubBus;
  events: EventRepository;
  permissions: PermissionBroker;
  quota: QuotaMeter;
};

/**
 * Servidor WebSocket. Responsabilidades: autenticar (hello), hacer el replay al reconectar,
 * pasar las peticiones al router y emitir eventos. La lógica de negocio vive en los servicios.
 */
export function startWsServer(deps: WsServerDeps, host: string, port: number): Server<ConnData> {
  const server = Bun.serve<ConnData>({
    hostname: host,
    port,
    fetch(req, srv) {
      const { pathname } = new URL(req.url);
      if (pathname === "/health") return new Response("ok");
      if (pathname === "/ws" && srv.upgrade(req, { data: { authed: false } })) return undefined;
      return new Response("Not found", { status: 404 });
    },
    websocket: {
      open(ws) {
        ws.data.helloTimer = setTimeout(() => ws.close(4001, "hello requerido"), HELLO_TIMEOUT_MS);
      },
      async message(ws, raw) {
        await handleMessage(deps, ws, typeof raw === "string" ? raw : raw.toString());
      },
      close(ws) {
        clearTimeout(ws.data.helloTimer);
      },
    },
  });
  broadcastBus(deps.bus, (msg) => server.publish(TOPIC, msg));
  return server;
}

async function handleMessage(deps: WsServerDeps, ws: ServerWebSocket<ConnData>, raw: string): Promise<void> {
  let id: string | undefined;
  try {
    const env = ClientEnvelope.parse(JSON.parse(raw));
    id = env.id;
    if (env.type === "hello") return hello(deps, ws, env.id, env.payload);
    if (!ws.data.authed) throw new ApiError("unauthorized", "Envía hello con el token primero.");
    const result = await deps.router.dispatch(env.type, env.payload);
    ws.send(envelope("ack", { replyTo: env.id, result }));
  } catch (err) {
    ws.send(envelope("error", { replyTo: id, ...toError(err) }));
  }
}

function hello(deps: WsServerDeps, ws: ServerWebSocket<ConnData>, id: string, payload: unknown): void {
  const p = ClientMessages.hello.safeParse(payload);
  if (!p.success || !deps.tokens.verify(p.data.token)) {
    ws.send(envelope("error", { replyTo: id, code: "unauthorized", message: "Token inválido." }));
    ws.close(4003, "token inválido");
    return;
  }
  clearTimeout(ws.data.helloTimer);
  ws.data.authed = true;
  ws.send(envelope("welcome", { hubVersion: PROTOCOL_VERSION, lastSeq: deps.events.lastSeq(), quota: deps.quota.current() }));
  // Replay de lo que la app se perdió, y luego los permisos que siguen pendientes.
  for (const e of deps.events.after(p.data.lastSeq ?? deps.events.lastSeq(), REPLAY_LIMIT)) {
    ws.send(envelope("session.event", { seq: e.seq, sessionId: e.sessionId, ts: e.ts, event: e.event }));
  }
  for (const req of deps.permissions.list()) ws.send(envelope("permission.requested", req));
  ws.subscribe(TOPIC);
  ws.send(envelope("ack", { replyTo: id }));
}

function toError(err: unknown): { code: string; message: string } {
  if (err instanceof ApiError || err instanceof SessionError) return { code: err.code, message: err.message };
  if (err instanceof SyntaxError) return { code: "bad_json", message: "JSON inválido." };
  if (err && typeof err === "object" && "issues" in err) return { code: "bad_envelope", message: "Sobre inválido: { type, id, payload }." };
  console.error("[ws] error inesperado", err);
  return { code: "internal", message: "Error interno del hub." };
}

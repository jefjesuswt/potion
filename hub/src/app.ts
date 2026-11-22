import { createHubBus } from "./hub-events.ts";
import { Router } from "./api/router.ts";
import { personaHandlers, permissionHandlers, sessionHandlers } from "./api/handlers.ts";
import { startWsServer } from "./api/ws-server.ts";
import type { TokenStore } from "./api/token-store.ts";
import { PersonaRepository } from "./personas/persona-repository.ts";
import { PermissionBroker } from "./permissions/permission-broker.ts";
import { QuotaMeter } from "./quota/quota-meter.ts";
import type { AgentRuntime } from "./runtime/agent-runtime.ts";
import { CapacityGuard, type MemoryProbe } from "./sessions/capacity-guard.ts";
import { SessionEventRecorder } from "./sessions/session-event-recorder.ts";
import { SessionService } from "./sessions/session-service.ts";
import { openDatabase } from "./store/database.ts";
import { EventRepository } from "./store/event-repository.ts";
import { PermissionRepository } from "./store/permission-repository.ts";
import { SessionRepository } from "./store/session-repository.ts";

export type HubOptions = {
  dbPath: string;
  personasDir: string;
  host: string;
  port: number;
  maxConcurrentSessions: number;
  minFreeMemoryMb: number;
  runtime: AgentRuntime;
  tokens: TokenStore;
  memoryProbe?: MemoryProbe;
};

/** Raíz de composición: crea y conecta todas las piezas. La usan main.ts, los tests y el smoke test. */
export function createHub(o: HubOptions) {
  const now = Date.now;
  const db = openDatabase(o.dbPath);
  const sessionsRepo = new SessionRepository(db);
  const events = new EventRepository(db);
  const permissionsRepo = new PermissionRepository(db);
  // Al arrancar no hay procesos vivos: lo que quedó abierto se cierra.
  sessionsRepo.markOrphansStopped(now());
  permissionsRepo.expireAllPending(now());

  const bus = createHubBus();
  const personas = new PersonaRepository(o.personasDir);
  const permissions = new PermissionBroker(permissionsRepo, bus);
  const quota = new QuotaMeter(bus);
  const sessions = new SessionService({
    sessions: sessionsRepo,
    events,
    personas,
    runtime: o.runtime,
    permissions,
    quota,
    recorder: new SessionEventRecorder(events, bus),
    capacity: new CapacityGuard(o.maxConcurrentSessions, o.minFreeMemoryMb, o.memoryProbe),
    bus,
  });

  const router = new Router()
    .register(personaHandlers(personas))
    .register(sessionHandlers(sessions))
    .register(permissionHandlers(permissions));

  const server = startWsServer({ router, tokens: o.tokens, bus, events, permissions, quota }, o.host, o.port);

  return {
    server,
    sessions,
    bus,
    url: `ws://${server.hostname}:${server.port}/ws`,
    async close() {
      sessions.stopAll();
      await server.stop(true);
      db.close();
    },
  };
}

export type Hub = ReturnType<typeof createHub>;

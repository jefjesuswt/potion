import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { QuotaMeter } from "../quota/quota-meter.ts";
import type { RuntimeCallbacks } from "../runtime/agent-runtime.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import type { SessionStatus } from "./session-status.ts";

/** Lo que la sesión decide por su cuenta: qué pasa al cerrar un turno o al morir el proceso. */
export type LifecycleHooks = {
  onTurnEnd(): void;
  onExit(error?: string): void;
};

export type RuntimeEventBridgeDeps = {
  status: SessionStatus;
  recorder: SessionEventRecorder;
  sessions: Pick<SessionRepository, "setRuntimeSessionId">;
  quota: QuotaMeter;
  permissions: PermissionBroker;
};

/**
 * Traduce lo que informa el runtime (RuntimeCallbacks) en efectos del hub:
 * log de eventos, estado de la sesión, cuota y permisos. El ciclo de vida lo deja a LifecycleHooks.
 */
export class RuntimeEventBridge {
  constructor(private readonly d: RuntimeEventBridgeDeps) {}

  callbacks(sessionId: string, personaId: string, hooks: LifecycleHooks): RuntimeCallbacks {
    return {
      onEvent: (event) => {
        // El estado cambia antes de publicar: quien reciba el turn_end ya ve la sesión en idle.
        if (event.kind === "turn_end") this.d.status.signal(sessionId, "turn_end");
        this.d.recorder.record(sessionId, event);
        if (event.kind === "turn_end") hooks.onTurnEnd();
      },
      onRuntimeSessionId: (id) => this.d.sessions.setRuntimeSessionId(sessionId, id),
      onQuota: (q) => this.d.quota.update(q),
      onExit: (error) => hooks.onExit(error),
      askPermission: async (ask, signal) => {
        this.d.status.signal(sessionId, "permission_wait");
        try {
          return await this.d.permissions.request(sessionId, personaId, ask, signal);
        } finally {
          // Con varias herramientas pidiendo permiso a la vez, se vuelve a running cuando no queda ninguno.
          if (!this.d.permissions.hasPendingFor(sessionId)) this.d.status.signal(sessionId, "permission_done");
        }
      },
    };
  }
}

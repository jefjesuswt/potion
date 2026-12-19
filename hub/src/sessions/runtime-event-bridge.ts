import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { QuotaMeter } from "../quota/quota-meter.ts";
import type { RuntimeCallbacks } from "../runtime/agent-runtime.ts";
import type { SessionEvent, SlashCommand } from "../protocol/index.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import type { SessionEventRecorder } from "./session-event-recorder.ts";
import type { SessionStatus } from "./session-status.ts";
import type { HubBus } from "../hub-events.ts";
import type { ModelCatalog } from "../models/model-catalog.ts";
import { truncate } from "../shared/tool-summary.ts";
import type { BackgroundCommands } from "../commands/background-commands.ts";
import type { PlanGate } from "../plans/plan-review-service.ts";
import type { QuestionBroker } from "../questions/question-broker.ts";
import type { SessionConnectorRegistry } from "./session-connectors.ts";
import type { CrewTracker } from "../crew/crew-tracker.ts";

const LAST_TEXT_MAX = 600;

/** Lo que la sesión decide por su cuenta: qué pasa al cerrar un turno o al morir el proceso. */
export type LifecycleHooks = {
  onTurnEnd(turn: Extract<SessionEvent, { kind: "turn_end" }>): void;
  onExit(error?: string): void;
  /** La lista de comandos de la sesión cambió (Claude la empuja al arrancar y si aparecen skills). */
  onCommands?(commands: SlashCommand[]): void;
};

export type RuntimeEventBridgeDeps = {
  status: SessionStatus;
  recorder: SessionEventRecorder;
  sessions: Pick<SessionRepository, "setRuntimeSessionId">;
  quota: QuotaMeter;
  permissions: PermissionBroker;
  questions: Pick<QuestionBroker, "ask" | "hasPendingFor">;
  bus: HubBus;
  models: Pick<ModelCatalog, "update">;
  commands: Pick<BackgroundCommands, "report" | "sessionEnded">;
  connectors?: Pick<SessionConnectorRegistry, "report">;
  crew?: Pick<CrewTracker, "apply">;
  /** Herramientas que se revisan como plan (ExitPlanMode) en vez de como permiso. */
  plans?: PlanGate;
};

const ACTIVITY_KINDS: ReadonlySet<SessionEvent["kind"]> = new Set(["text_delta", "text", "tool_use"]);

/**
 * Traduce lo que informa el runtime (RuntimeCallbacks) en efectos del hub:
 * log de eventos, estado de la sesión, cuota y permisos. El ciclo de vida lo deja a LifecycleHooks.
 */
export class RuntimeEventBridge {
  constructor(private readonly d: RuntimeEventBridgeDeps) {}

  callbacks(sessionId: string, personaId: string, hooks: LifecycleHooks): RuntimeCallbacks {
    let lastText = "";
    return {
      onEvent: (event) => {
        if (event.kind === "text") lastText = event.text;
        // El estado cambia antes de publicar: quien reciba el turn_end ya ve la sesión en idle.
        if (event.kind === "turn_end") this.d.status.signal(sessionId, "turn_end");
        // Un steer que llegó durante una respuesta de solo texto lo atiende el SDK en un turno nuevo,
        // después del turn_end y sin ninguna señal: la primera actividad devuelve la sesión a running.
        else if (ACTIVITY_KINDS.has(event.kind)) this.d.status.signal(sessionId, "activity");
        this.d.recorder.record(sessionId, event);
        if (event.kind === "turn_end") {
          hooks.onTurnEnd(event);
          this.d.bus.emit("session.turn_ended", { sessionId, outcome: event.outcome, lastText: truncate(lastText, LAST_TEXT_MAX) });
          lastText = "";
        }
      },
      onRuntimeSessionId: (id) => this.d.sessions.setRuntimeSessionId(sessionId, id),
      onQuota: (q) => this.d.quota.update(q),
      onModels: (m) => this.d.models.update(m),
      onCommand: (command, read, stop) => this.d.commands.report(sessionId, command, read, stop),
      onConnectors: (list) => this.d.connectors?.report(sessionId, list),
      onCrew: (event) => this.d.crew?.apply(sessionId, event),
      onCommands: (commands) => hooks.onCommands?.(commands),
      onExit: (error) => {
        this.d.commands.sessionEnded(sessionId);
        hooks.onExit(error);
      },
      askPermission: async (ask, signal) => {
        this.d.status.signal(sessionId, "permission_wait");
        try {
          if (this.d.plans?.handles(ask.toolName)) return await this.d.plans.review(sessionId, personaId, ask, signal);
          return await this.d.permissions.request(sessionId, personaId, ask, signal);
        } finally {
          // Con varias herramientas pidiendo permiso a la vez, se vuelve a running cuando no queda ninguno.
          if (!this.d.permissions.hasPendingFor(sessionId) && !this.d.questions.hasPendingFor(sessionId)) this.d.status.signal(sessionId, "permission_done");
        }
      },
      // El estado de espera lo lleva el QuestionBroker (también lo usa la herramienta clarify).
      askQuestions: (draft, signal) => this.d.questions.ask(sessionId, personaId, draft, signal),
    };
  }
}

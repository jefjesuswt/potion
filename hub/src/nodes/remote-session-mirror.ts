import type { HubBus } from "../hub-events.ts";
import { EPHEMERAL_KINDS, HubMessages, type SessionSummary } from "../protocol/index.ts";
import type { EventRepository } from "../store/event-repository.ts";
import type { SessionRepository } from "../store/session-repository.ts";

/**
 * Espejo en el hub principal de las sesiones que corren en un nodo (docs/decisions/0046, fase 2).
 * Guarda el registro con el mismo id y `node_id`, graba los eventos en el EventRepository del principal
 * (con su propio `seq` para el replay y el historial offline) y reenvía los eventos al bus.
 */
export class RemoteSessionMirror {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly events: EventRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  /** Registra o actualiza el espejo cuando el nodo crea una sesión (`loose.continue` o `session.start`). */
  register(nodeId: string, summary: SessionSummary): SessionSummary {
    const mirrored: SessionSummary = { ...summary, nodeId };
    const existing = this.sessions.get(summary.id);
    if (!existing) {
      this.sessions.insert({ ...mirrored, runtimeSessionId: null }, false);
    } else if (existing.nodeId === nodeId) {
      this.sessions.updateState(summary.id, summary.state, summary.updatedAt);
      this.sessions.setTitle(summary.id, summary.title);
      this.sessions.updateSettings(
        summary.id,
        { model: summary.model, effort: summary.effort, permissionMode: summary.permissionMode },
        summary.updatedAt,
      );
    }
    return mirrored;
  }

  /** Actualiza los ajustes del espejo tras `session.configure` en el nodo. */
  updateSettings(nodeId: string, summary: SessionSummary): SessionSummary {
    const existing = this.sessions.get(summary.id);
    if (existing?.nodeId === nodeId) {
      this.sessions.updateSettings(
        summary.id,
        { model: summary.model, effort: summary.effort, permissionMode: summary.permissionMode },
        summary.updatedAt,
      );
    }
    return { ...summary, nodeId };
  }

  /** Recibe `session.event` desde un nodo: lo graba con el `seq` del principal y lo publica en el bus. */
  onSessionEvent(nodeId: string, payload: unknown): void {
    const parsed = HubMessages["session.event"].safeParse(payload);
    if (!parsed.success) return;
    const { sessionId, ts, event } = parsed.data;
    const existing = this.sessions.get(sessionId);
    // Un nodo nunca puede inyectar eventos en sesiones locales ni de otro nodo.
    if (existing && existing.nodeId !== nodeId) return;
    const seq = EPHEMERAL_KINDS.has(event.kind) ? null : this.events.append(sessionId, ts, event);
    this.bus.emit("session.event", { seq, sessionId, ts, event });
  }

  /** Recibe `session.status` desde un nodo: actualiza estado/título del espejo y lo publica en el bus. */
  onSessionStatus(nodeId: string, payload: unknown): void {
    const parsed = HubMessages["session.status"].safeParse(payload);
    if (!parsed.success) return;
    const { sessionId, state, title } = parsed.data;
    const existing = this.sessions.get(sessionId);
    if (existing && existing.nodeId !== nodeId) return;
    if (existing) {
      this.sessions.updateState(sessionId, state, this.now());
      if (title) this.sessions.setTitle(sessionId, title);
    }
    this.bus.emit("session.status", parsed.data);
  }
}

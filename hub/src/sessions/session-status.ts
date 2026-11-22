import type { HubBus } from "../hub-events.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import { nextState, type SessionSignal } from "./session-state.ts";

/**
 * Único punto que cambia el estado de una sesión: aplica la tabla de transiciones,
 * lo persiste y publica `session.status`. Una señal que no aplica no hace nada.
 */
export class SessionStatus {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  signal(sessionId: string, signal: SessionSignal): void {
    const record = this.sessions.get(sessionId);
    if (!record) return;
    const next = nextState(record.state, signal);
    if (next === record.state) return;
    this.sessions.updateState(sessionId, next, this.now());
    this.bus.emit("session.status", { sessionId, state: next });
  }
}

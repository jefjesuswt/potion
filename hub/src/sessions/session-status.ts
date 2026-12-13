import type { HubBus } from "../hub-events.ts";
import type { SessionSettings } from "../protocol/index.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import { nextState, type SessionSignal } from "./session-state.ts";

/**
 * Único punto que publica `session.status`: el estado (con la tabla de transiciones) y los ajustes
 * (modelo, esfuerzo y modo). Los persiste y avisa a todos los clientes. Una señal que no aplica no hace nada.
 */
export class SessionStatus {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  signal(sessionId: string, signal: SessionSignal, reason?: string): void {
    const record = this.sessions.get(sessionId);
    if (!record) return;
    const next = nextState(record.state, signal);
    if (next === record.state) return;
    const ended = next === "stopped" || next === "error";
    const detail = ended ? (reason?.trim() || (next === "error" ? "error" : "stopped")) : undefined;
    const at = this.now();
    this.sessions.updateState(sessionId, next, at, detail);
    this.bus.emit("session.status", { sessionId, state: next });
    if (ended) this.bus.emit("session.stopped", { sessionId, state: next, reason: detail!, at });
  }

  /** Guarda los ajustes y los publica, para que todos los clientes vean el mismo modo y modelo. */
  settings(sessionId: string, settings: SessionSettings): void {
    const record = this.sessions.get(sessionId);
    if (!record) return;
    this.sessions.updateSettings(sessionId, settings, this.now());
    this.bus.emit("session.status", { sessionId, state: record.state, settings });
  }
}

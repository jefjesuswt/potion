import type { SessionSummary } from "../protocol/index.ts";
import type { EventRepository, StoredEvent } from "../store/event-repository.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import { SessionError } from "./session-error.ts";

/** Lecturas de sesiones (listado e historial). No cambian nada, así que no pasan por SessionService. */
export class SessionQueries {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly events: EventRepository,
  ) {}

  list(personaId?: string): SessionSummary[] {
    return this.sessions.list(personaId).map(toSummary);
  }

  history(sessionId: string, afterSeq?: number, limit?: number): StoredEvent[] {
    if (!this.sessions.get(sessionId)) throw new SessionError("not_found", `No existe la sesión "${sessionId}".`);
    return this.events.forSession(sessionId, afterSeq, limit);
  }
}

/** Lo que ve la app de una sesión: el registro sin los datos internos del runtime. */
export function toSummary({ runtimeSessionId: _internal, ...summary }: SessionRecord): SessionSummary {
  return summary;
}

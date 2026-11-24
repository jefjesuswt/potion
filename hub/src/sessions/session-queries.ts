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
    const previews = this.events.lastMessages();
    return this.sessions.list(personaId).map((r) => ({ ...toSummary(r), preview: previews.get(r.id) }));
  }

  /** Carpeta de trabajo de una sesión (para git, el explorador…). */
  projectDir(sessionId: string): string {
    const s = this.sessions.get(sessionId);
    if (!s) throw new SessionError("not_found", `Session "${sessionId}" not found.`);
    return s.projectDir;
  }

  history(sessionId: string, afterSeq?: number, limit?: number): StoredEvent[] {
    if (!this.sessions.get(sessionId)) throw new SessionError("not_found", `Session "${sessionId}" not found.`);
    return this.events.forSession(sessionId, afterSeq, limit);
  }
}

/** Lo que ve la app de una sesión: el registro sin los datos internos del runtime. */
export function toSummary({ runtimeSessionId: _internal, ...summary }: SessionRecord): SessionSummary {
  return summary;
}

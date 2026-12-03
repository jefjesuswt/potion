import type { Actor } from "../protocol/index.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { Persona } from "../personas/persona.ts";
import type { SessionRecord, SessionRepository } from "../store/session-repository.ts";
import { SessionError } from "./session-error.ts";

/** Busca sesiones y personas, y decide quién puede controlar una sesión. Lanza `SessionError` si no se puede. */
export class SessionAccess {
  constructor(
    private readonly personas: Pick<PersonaRepository, "get">,
    private readonly sessions: Pick<SessionRepository, "get">,
  ) {}

  persona(id: string): Persona {
    const persona = this.personas.get(id);
    if (!persona) throw new SessionError("not_found", `Persona "${id}" not found.`);
    return persona;
  }

  record(id: string): SessionRecord {
    const record = this.sessions.get(id);
    if (!record) throw new SessionError("not_found", `Session "${id}" not found.`);
    return record;
  }

  /**
   * Tú puedes controlar cualquier sesión local. Una sesión (el coordinador) solo controla a sus hijas:
   * así un agente nunca puede dirigir tus sesiones ni las de otro coordinador. Los espejos de sesiones
   * de un nodo los gestiona su nodo.
   */
  controllable(sessionId: string, actor: Actor): SessionRecord {
    const record = this.record(sessionId);
    if (record.nodeId) throw new SessionError("invalid", "Remote sessions are managed by their node.");
    if (actor.kind === "session" && record.parentSessionId !== actor.sessionId) {
      throw new SessionError("forbidden", "A session can only control the sessions it started.");
    }
    return record;
  }
}

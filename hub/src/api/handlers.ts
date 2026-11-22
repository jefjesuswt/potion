import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { SessionService } from "../sessions/session-service.ts";
import { ApiError, type HandlerMap } from "./router.ts";

/** Handlers de personas. */
export const personaHandlers = (personas: PersonaRepository): HandlerMap => ({
  "personas.list": () =>
    personas.list().map((p) => ({ id: p.id, name: p.name, role: p.role, model: p.model, color: p.color })),
});

/** Handlers de sesiones. */
export const sessionHandlers = (sessions: SessionService): HandlerMap => ({
  "sessions.list": ({ personaId }) => sessions.list(personaId),
  "session.start": (p) => sessions.start(p),
  "session.send": ({ sessionId, text, mode }) => sessions.send(sessionId, text, mode),
  "session.interrupt": ({ sessionId, text }) => sessions.interrupt(sessionId, text),
  "session.stop": ({ sessionId }) => sessions.stop(sessionId),
  "session.history": ({ sessionId, afterSeq, limit }) => sessions.history(sessionId, afterSeq, limit),
});

/** Handlers de permisos. */
export const permissionHandlers = (permissions: PermissionBroker): HandlerMap => ({
  "permissions.list": () => permissions.list(),
  "permission.respond": (p) => {
    if (!permissions.respond(p)) throw new ApiError("not_pending", "Esa petición de permiso ya no está pendiente.");
  },
});

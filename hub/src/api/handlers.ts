import type { Actor } from "../protocol/index.ts";
import type { BoardService } from "../board/board-service.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { SessionService } from "../sessions/session-service.ts";
import type { SessionQueries } from "../sessions/session-queries.ts";
import { ApiError, type HandlerMap } from "./router.ts";

/** Handlers de personas. */
export const personaHandlers = (personas: PersonaRepository): HandlerMap => ({
  "personas.list": () =>
    personas.list().map((p) => ({ id: p.id, name: p.name, role: p.role, model: p.model, color: p.color })),
});

/** Handlers de sesiones. */
export const sessionHandlers = (sessions: SessionService, queries: SessionQueries): HandlerMap => ({
  "sessions.list": ({ personaId }) => queries.list(personaId),
  "session.start": (p) => sessions.start(p),
  "session.send": ({ sessionId, text, mode }) => sessions.send(sessionId, text, mode),
  "session.interrupt": ({ sessionId, text }) => sessions.interrupt(sessionId, text),
  "session.stop": ({ sessionId }) => sessions.stop(sessionId),
  "session.history": ({ sessionId, afterSeq, limit }) => queries.history(sessionId, afterSeq, limit),
});

/** Handlers de permisos. */
export const permissionHandlers = (permissions: PermissionBroker): HandlerMap => ({
  "permissions.list": () => permissions.list(),
  "permission.respond": (p) => {
    if (!permissions.respond(p)) throw new ApiError("not_pending", "Esa petición de permiso ya no está pendiente.");
  },
});

/** Lo que llega por la app siempre lo hace el humano. Las sesiones actuarán vía MCP (fase 3). */
const HUMAN: Actor = { kind: "human" };

/** Handlers del kanban. */
export const boardHandlers = (board: BoardService): HandlerMap => ({
  "board.get": ({ projectDir }) => board.list(projectDir),
  "card.create": (p) => board.create(p),
  "card.update": ({ cardId, ...patch }) => board.update(cardId, patch),
  "card.move": ({ cardId, to, reason }) => board.move(cardId, to, HUMAN, reason),
  "card.assign": ({ cardId, ...input }) => board.assign(cardId, input),
  "card.comment": ({ cardId, text }) => board.comment(cardId, text, HUMAN),
  "evidence.attach": ({ cardId, path, kind }) => board.attachEvidence(cardId, { path, kind }, HUMAN),
  "verdict.submit": ({ cardId, ...input }) => board.submitVerdict(cardId, input, HUMAN),
});

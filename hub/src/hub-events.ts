import type { Card, CardStatus, HubPayload, Verdict } from "./protocol/index.ts";
import { EventBus } from "./shared/event-bus.ts";

/**
 * Eventos internos del hub. Los del protocolo los reenvía la API tal cual a la app (bus-broadcaster);
 * los de dominio (más abajo) solo los consumen piezas internas: push y aviso al coordinador.
 */
export type HubEvents = {
  "session.event": HubPayload<"session.event">;
  "session.status": HubPayload<"session.status">;
  "permission.requested": HubPayload<"permission.requested">;
  "permission.resolved": HubPayload<"permission.resolved">;
  quota: HubPayload<"quota">;
  "board.changed": HubPayload<"board.changed">;
  "debate.changed": HubPayload<"debate.changed">;
  notice: HubPayload<"notice">;
  "terminal.output": HubPayload<"terminal.output">;
  "terminal.exit": HubPayload<"terminal.exit">;
  "command.changed": HubPayload<"command.changed">;
  "routine.changed": HubPayload<"routine.changed">;
  "routine.deleted": HubPayload<"routine.deleted">;
  "memory.proposal.changed": HubPayload<"memory.proposal.changed">;
  "plan.changed": HubPayload<"plan.changed">;
  "questions.changed": HubPayload<"questions.changed">;
  "nodes.changed": HubPayload<"nodes.changed">;
  "browser.changed": HubPayload<"browser.changed">;
  "browser.frame": HubPayload<"browser.frame">;
  "artifact.changed": HubPayload<"artifact.changed">;
  "personas.changed": HubPayload<"personas.changed">;
  "session.connectors": HubPayload<"session.connectors">;
  "session.crew": HubPayload<"session.crew">;
  // ---- eventos de dominio (no salen hacia la app) ----
  /** Un turno terminó. `lastText` es el último texto del agente en ese turno, recortado. */
  "session.turn_ended": { sessionId: string; outcome: "success" | "error" | "interrupted"; lastText: string };
  /** Una sesión se paró o cayó, con el motivo (aviso al coordinador). */
  "session.stopped": { sessionId: string; state: "stopped" | "error"; reason: string; at: number };
  "verdict.submitted": { card: Card; verdict: Verdict };
  /** Cambio de columna de una tarjeta, con el estado anterior (lo conoce el servicio, no quien escucha). */
  "card.status_changed": { card: Card; prevStatus: CardStatus };
};

export type HubBus = EventBus<HubEvents>;
export const createHubBus = (): HubBus => new EventBus<HubEvents>();

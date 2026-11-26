import type { Database } from "bun:sqlite";
import type { HubBus } from "../hub-events.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { SessionSignal } from "../sessions/session-state.ts";
import { QuestionRepository } from "../store/question-repository.ts";
import { QuestionBroker } from "./question-broker.ts";

export type QuestionWiring = {
  db: Database;
  bus: HubBus;
  permissions: Pick<PermissionBroker, "hasPendingFor">;
  /** Se resuelven tarde: SessionStatus y SessionService dependen a su vez del broker (vía el bridge). */
  signal(sessionId: string, signal: SessionSignal): void;
  send(sessionId: string, text: string): void;
};

/** Crea el QuestionBroker con su estado de espera compartido con los permisos y la entrega de respuestas tardías. */
export function createQuestions(w: QuestionWiring): QuestionBroker {
  const broker = new QuestionBroker({
    repo: new QuestionRepository(w.db),
    bus: w.bus,
    waiting: (id, waiting) => {
      if (waiting) w.signal(id, "permission_wait");
      else if (!w.permissions.hasPendingFor(id)) w.signal(id, "permission_done");
    },
    deliver: (id, text) => {
      try {
        w.send(id, text);
      } catch (err) {
        console.error(`[questions] no pude entregar las respuestas a ${id}:`, (err as Error).message);
      }
    },
  });
  broker.start();
  return broker;
}

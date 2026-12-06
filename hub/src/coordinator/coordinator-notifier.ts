import type { HubBus } from "../hub-events.ts";
import type { SessionRepository } from "../store/session-repository.ts";

/** Lo que el aviso necesita de las sesiones: saber si la madre está viva y escribirle. */
export type ParentChannel = {
  isLive(sessionId: string): boolean;
  notify(sessionId: string, text: string, topic: "child_turn"): void;
};

/**
 * Cuando una sesión hija termina un turno o falla, avisa a la sesión que la lanzó (el coordinador)
 * con un mensaje corto: estado y el último texto del hijo, nunca el transcript (SPEC §8).
 * Se encola (`queue`) para no cortar lo que el coordinador esté haciendo, y solo si sigue vivo:
 * no se reanuda un coordinador detenido solo para avisarle.
 */
export class CoordinatorNotifier {
  constructor(
    private readonly bus: HubBus,
    private readonly sessions: Pick<SessionRepository, "get">,
    private readonly parents: ParentChannel,
  ) {}

  start(): () => void {
    const offs = [
      this.bus.on("session.turn_ended", ({ sessionId, outcome, lastText }) => this.notify(sessionId, outcome, lastText), { deferred: true }),
      this.bus.on("session.status", ({ sessionId, state }) => state === "error" && this.notify(sessionId, "error", ""), { deferred: true }),
    ];
    return () => offs.forEach((off) => off());
  }

  private notify(childId: string, outcome: string, lastText: string): void {
    const child = this.sessions.get(childId);
    const parentId = child?.parentSessionId;
    if (!child || !parentId || !this.parents.isLive(parentId)) return;
    const summary = lastText.trim() ? `\n${lastText.trim()}` : "";
    this.parents.notify(parentId, `[potion] «${child.title}» (${childId}) finished a turn: ${outcome}.${summary}`, "child_turn");
  }
}

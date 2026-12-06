import type { HubBus } from "../hub-events.ts";
import type { Card } from "../protocol/index.ts";
import type { SessionRepository } from "../store/session-repository.ts";

/** Sesiones que el hub lanza por su cuenta: su turno no es trabajo del coordinador (ruido). */
const SILENT_STARTERS = new Set(["review", "arena", "debate", "routine"]);

/** Lo que el aviso necesita de las sesiones: saber si la madre está viva y escribirle. */
export type ParentChannel = {
  isLive(sessionId: string): boolean;
  notify(sessionId: string, text: string, topic: "child_turn"): void;
};

/**
 * Avisos al coordinador (decisión 0008, enmienda de esta tarjeta).
 * - El fin de turno de un worker (startedBy agent/you) avisa igual que siempre.
 * - Las sesiones de revisión/arena/debate/routine nunca avisan al coordinador.
 * - La tarjeta sí avisa cuando cambia de estado de verdad (verified, blocked).
 * - 3 FAIL seguidos del mismo worker en la misma tarjeta escalan 1 vez; un PASS reinicia.
 * El revisor no habla con el worker: el único canal con él es el veredicto (verdict-feedback).
 * Se encola (`queue`) para no cortar lo que el coordinador esté haciendo, y solo si sigue vivo.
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
      this.bus.on("board.changed", (card) => this.notifyBoard(card), { deferred: true }),
      this.bus.on("verdict.submitted", ({ card, verdict }) => this.notifyEscalation(card, verdict.verdict, verdict.reason), { deferred: true }),
    ];
    return () => offs.forEach((off) => off());
  }

  private notify(childId: string, outcome: string, lastText: string): void {
    const child = this.sessions.get(childId);
    if (!child || SILENT_STARTERS.has(child.startedBy ?? "")) return;
    const parentId = child.parentSessionId;
    if (!parentId || !this.parents.isLive(parentId)) return;
    const summary = lastText.trim() ? `\n${lastText.trim()}` : "";
    this.parents.notify(parentId, `[potion] «${child.title}» (${childId}) finished a turn: ${outcome}.${summary}`, "child_turn");
  }

  /** verified/blocked: el coordinador se entera una vez, venga de quien venga el movimiento. */
  private notifyBoard(card: Card): void {
    if (card.status !== "verified" && card.status !== "blocked") return;
    const coordinator = this.coordinatorOf(card);
    if (!coordinator) return;
    const detail = card.status === "blocked" && card.blockedReason ? `: ${card.blockedReason}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) is now ${card.status}${detail}.`, "child_turn");
  }

  /** 3 FAIL seguidos del mismo worker en la misma tarjeta: 1 aviso de escalado. Un PASS reinicia. */
  private notifyEscalation(card: Card, verdict: string, reason: string): void {
    if (verdict !== "FAIL") return;
    if (trailingFails(card) !== 3) return;
    const coordinator = this.coordinatorOf(card);
    if (!coordinator) return;
    const why = reason.trim() ? `: ${reason.trim()}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) got 3 FAILs in a row${why}. Escalation: mira la tarjeta.`, "child_turn");
  }

  /** Coordinador a avisar: el padre de la sesión owner de la tarjeta, si sigue vivo. */
  private coordinatorOf(card: Card): string | null {
    const ownerId = card.ownerSessionId;
    if (!ownerId) return null;
    const owner = this.sessions.get(ownerId);
    const parentId = owner?.parentSessionId;
    if (!parentId || !this.parents.isLive(parentId)) return null;
    return parentId;
  }
}

/** FAILs seguidos al final de la tarjeta (un PASS o BLOCKED entre medias reinicia la cuenta). */
function trailingFails(card: Card): number {
  let n = 0;
  for (let i = card.verdicts.length - 1; i >= 0; i--) {
    if (card.verdicts[i]!.verdict !== "FAIL") break;
    n++;
  }
  return n;
}

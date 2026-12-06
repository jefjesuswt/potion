import type { HubBus } from "../hub-events.ts";
import type { Card, CardStatus, PotionTopic, Verdict } from "../protocol/index.ts";
import type { SessionRepository } from "../store/session-repository.ts";

/** Sesiones que el hub lanza por su cuenta: su turno no es trabajo del coordinador (ruido). */
const SILENT_STARTERS = new Set(["review", "arena", "debate", "routine"]);

/** Lo que el aviso necesita de las sesiones: saber si la madre está viva y escribirle. */
export type ParentChannel = {
  isLive(sessionId: string): boolean;
  notify(sessionId: string, text: string, topic: PotionTopic): void;
};

/**
 * Avisos al coordinador (decisión 0008, enmienda de esta tarjeta).
 * - El fin de turno de un worker (startedBy agent/you) avisa igual que siempre.
 * - Las sesiones de revisión/arena/debate/routine nunca avisan al coordinador.
 * - La tarjeta avisa cuando cambia de estado de verdad a verified o blocked; un comentario,
 *   una evidencia o una reasignación posterior no reavisa.
 * - 3 FAIL seguidos del mismo owner en la misma tarjeta escalan 1 vez; un PASS (o cambiar
 *   el owner) reinicia la cuenta.
 * El revisor no habla con el worker: el único canal con él es el veredicto (verdict-feedback).
 * Se encola (`queue`) para no cortar lo que el coordinador esté haciendo, y solo si sigue vivo.
 */
export class CoordinatorNotifier {
  /** Último estado visto por tarjeta: solo la transición a verified/blocked avisa, no el estado. */
  private readonly lastStatus = new Map<string, CardStatus>();
  /** Racha de FAILs por tarjeta, ligada al owner que los recibió. */
  private readonly failStreaks = new Map<string, { owner: string; fails: number }>();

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
      this.bus.on("verdict.submitted", ({ card, verdict }) => this.notifyEscalation(card, verdict), { deferred: true }),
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

  /** Transición a verified/blocked: el coordinador se entera una vez. Lo posterior no reavisa. */
  private notifyBoard(card: Card): void {
    const prev = this.lastStatus.get(card.id);
    this.lastStatus.set(card.id, card.status);
    if (prev === undefined) return; // primera vez que la vemos: registrar sin avisar
    if (card.status !== "verified" && card.status !== "blocked") return;
    if (prev === card.status) return; // comentario, evidencia o reasignación: no es un cambio
    const coordinator = this.coordinatorOf(card);
    if (!coordinator) return;
    const detail = card.status === "blocked" && card.blockedReason ? `: ${card.blockedReason}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) is now ${card.status}${detail}.`, "verdict");
  }

  /** 3 FAIL seguidos del mismo owner en la misma tarjeta: 1 aviso de escalado. */
  private notifyEscalation(card: Card, verdict: Verdict): void {
    const owner = card.ownerSessionId;
    if (verdict.verdict !== "FAIL" || !owner) {
      this.failStreaks.delete(card.id); // un PASS, un BLOCKED o irse el owner reinicia la cuenta
      return;
    }
    const streak = this.failStreaks.get(card.id);
    const fails = streak && streak.owner === owner ? streak.fails + 1 : 1;
    this.failStreaks.set(card.id, { owner, fails });
    if (fails !== 3) return;
    const coordinator = this.coordinatorOf(card);
    if (!coordinator) return;
    const why = verdict.reason.trim() ? `: ${verdict.reason.trim()}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) has 3 FAILs in a row${why}. Escalating to the coordinator.`, "verdict");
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

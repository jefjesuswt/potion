import type { HubBus } from "../hub-events.ts";
import type { Card, PotionTopic, SessionStarter, Verdict } from "../protocol/index.ts";
import { truncate } from "../shared/tool-summary.ts";
import { COORDINATOR_STOP_REASON } from "../sessions/stop-reason.ts";

/** Sesiones que el hub lanza por su cuenta: su turno no es trabajo del coordinador (ruido). */
const SILENT_STARTERS: ReadonlySet<SessionStarter> = new Set(["review", "arena", "debate", "routine"]);

/** Lo mínimo que el aviso necesita de una sesión. */
export type SessionLookup = {
  get(id: string): { parentSessionId: string | null; startedBy?: SessionStarter; title: string } | null;
};

/** Lo que el aviso necesita de las sesiones: saber si la madre está viva y escribirle. */
export type ParentChannel = {
  isLive(sessionId: string): boolean;
  notify(sessionId: string, text: string, topic: PotionTopic): void;
};

/**
 * Avisos al coordinador (decisión 0008, enmienda de esta tarjeta).
 * - El fin de turno de un worker (startedBy agent/you) avisa igual que siempre.
 * - Las sesiones de revisión/arena/debate/routine nunca avisan al coordinador.
 * - La tarjeta avisa cuando cambia de estado de verdad a verified o blocked. El anterior
 *   lo trae el evento del servicio: un reinicio no pierde transiciones. La entrada en review
 *   con gates en verde la avisa review-auto, con el resultado de la revisión automática.
 * - 3 FAIL seguidos del mismo owner en la misma tarjeta escalan 1 vez. La racha se calcula
 *   de los veredictos (cada uno guarda su owner): un reinicio tampoco la pierde.
 * El revisor no habla con el worker: el único canal con él es el veredicto (verdict-feedback).
 * Se encola (`queue`) para no cortar lo que el coordinador esté haciendo, y solo si sigue vivo.
 */
export class CoordinatorNotifier {
  constructor(
    private readonly bus: HubBus,
    private readonly sessions: SessionLookup,
    private readonly parents: ParentChannel,
  ) {}

  start(): () => void {
    const offs = [
      this.bus.on("session.turn_ended", ({ sessionId, outcome, lastText }) => this.notify(sessionId, outcome, lastText), { deferred: true }),
      this.bus.on("session.stopped", ({ sessionId, reason }) => this.notifyStopped(sessionId, reason), { deferred: true }),
      this.bus.on("card.status_changed", ({ card }) => this.notifyBoard(card), { deferred: true }),
      this.bus.on("verdict.submitted", ({ card, verdict }) => this.notifyEscalation(card, verdict), { deferred: true }),
    ];
    return () => offs.forEach((off) => off());
  }

  private notify(childId: string, outcome: string, lastText: string): void {
    const child = this.sessions.get(childId);
    if (!child || (child.startedBy && SILENT_STARTERS.has(child.startedBy))) return;
    const parentId = child.parentSessionId;
    if (!parentId || !this.parents.isLive(parentId)) return;
    const summary = lastText.trim() ? `\n${lastText.trim()}` : "";
    this.parents.notify(parentId, `[potion] «${child.title}» (${childId}) finished a turn: ${outcome}.${summary}`, "child_turn");
  }

  /**
   * La sesión hija se paró o cayó por su cuenta: el coordinador se entera con el motivo.
   * Se calla el `session_stop` que pidió él mismo (ya lo sabe) y las sesiones que lanza el hub (revisión, arena…).
   */
  private notifyStopped(childId: string, reason: string): void {
    if (reason === COORDINATOR_STOP_REASON) return;
    const child = this.sessions.get(childId);
    if (!child || (child.startedBy && SILENT_STARTERS.has(child.startedBy))) return;
    const parentId = child.parentSessionId;
    if (!parentId || !this.parents.isLive(parentId)) return;
    this.parents.notify(parentId, `[potion] «${child.title}» (${childId}) stopped: ${reason}.`, "child_turn");
  }

  /** Transición a verified/blocked: el coordinador se entera una vez. Lo demás no llega aquí. */
  private notifyBoard(card: Card): void {
    if (card.status !== "verified" && card.status !== "blocked") return;
    const coordinator = coordinatorOf(card, this.sessions, this.parents);
    if (!coordinator) return;
    const detail = card.status === "blocked" && card.blockedReason ? `: ${card.blockedReason}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) is now ${card.status}${detail}.`, "verdict");
  }

  /** 3 FAIL seguidos del mismo owner en la misma tarjeta: 1 aviso de escalado. */
  private notifyEscalation(card: Card, verdict: Verdict): void {
    if (verdict.verdict !== "FAIL" || failStreak(card) !== 3) return;
    const coordinator = this.coordinatorOf(card);
    if (!coordinator) return;
    const why = verdict.reason.trim() ? `: ${truncate(verdict.reason, 200)}` : "";
    this.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) has 3 FAILs in a row${why}. Escalating to the coordinator.`, "verdict");
  }

  /** Coordinador a avisar: el padre de la sesión owner de la tarjeta, si sigue vivo. */
  private coordinatorOf(card: Card): string | null {
    return coordinatorOf(card, this.sessions, this.parents);
  }
}

/** Coordinador a avisar: el padre de la sesión owner de la tarjeta, si sigue vivo. */
export function coordinatorOf(
  card: Card,
  sessions: SessionLookup,
  parents: ParentChannel,
): string | null {
  const ownerId = card.ownerSessionId;
  if (!ownerId) return null;
  const owner = sessions.get(ownerId);
  const parentId = owner?.parentSessionId;
  if (!parentId || !parents.isLive(parentId)) return null;
  return parentId;
}

/** FAILs seguidos al final de la tarjeta del owner actual (un PASS, un BLOCKED o un cambio de owner reinicia). */
export function failStreak(card: Card): number {
  const owner = card.ownerSessionId;
  if (!owner) return 0;
  let n = 0;
  for (let i = card.verdicts.length - 1; i >= 0; i--) {
    const v = card.verdicts[i]!;
    if (v.verdict !== "FAIL") break;
    if (v.ownerSessionId !== undefined && v.ownerSessionId !== owner) break;
    n++;
  }
  return n;
}

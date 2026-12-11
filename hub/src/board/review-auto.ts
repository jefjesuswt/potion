import type { HubBus } from "../hub-events.ts";
import type { Actor, Card } from "../protocol/index.ts";
import { harnessFile } from "../gates/harness.ts";
import type { BoardService } from "./board-service.ts";
import type { CardReview } from "./card-review.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { SessionRepository } from "../store/session-repository.ts";

const HUB: Actor = { kind: "human" };

export type ReviewAutoDeps = {
  bus: HubBus;
  board: Pick<BoardService, "comment">;
  review: Pick<CardReview, "request" | "hasPending">;
  personas: Pick<PersonaRepository, "list" | "get">;
  sessions: Pick<SessionRepository, "get">;
};

/**
 * Revisión automática (punto 2 de ac203f2d): cuando una tarjeta entra en review con gates en
 * verde, el hub lanza card_review con el revisor por defecto, que no puede ser el autor.
 * - El revisor por defecto sale de `reviewers` en `.potion/harness.json` (ids en orden);
 *   sin eso, la primera persona con rol revisor/verificador.
 * - Sin revisor configurado, solo avisa (eso ya lo hace CoordinatorNotifier): no hace nada.
 * - Respeta el límite de slots: `sessions.start` encola si no hay hueco; si ni encolar se
 *   puede, lo deja como comentario y el coordinador lo pide a mano.
 */
export class ReviewAutoStarter {
  constructor(private readonly d: ReviewAutoDeps) {}

  start(): () => void {
    return this.d.bus.on("card.status_changed", ({ card, prevStatus }) => this.maybeReview(card, prevStatus), { deferred: true });
  }

  private maybeReview(card: Card, prevStatus: Card["status"]): void {
    if (card.status !== "review" || prevStatus === "review") return;
    if (!isGreenReview(card)) return;
    if (this.d.review.hasPending(card.id)) return;
    const personaId = this.pickReviewer(card);
    if (!personaId) return; // sin revisor: solo el aviso del notifier
    try {
      this.d.review.request(card.id, personaId, HUB);
    } catch (err) {
      this.d.board.comment(card.id, `Auto-review couldn't start (${(err as Error).message}): ask a review with card_review.`, HUB);
    }
  }

  /** Primer candidato que existe y no es el autor; undefined si no hay. */
  private pickReviewer(card: Card): string | undefined {
    const configured = harnessFile.load(card.projectDir)?.reviewers;
    const candidates =
      configured?.length
        ? configured
        : this.d.personas.list().filter((p) => p.role === "revisor" || p.role === "verificador").map((p) => p.id);
    const author = card.ownerSessionId ? this.d.sessions.get(card.ownerSessionId)?.personaId : undefined;
    return candidates.find((id) => id !== author && this.d.personas.get(id));
  }
}

/** Verde de verdad: pasada completa de review, no un re-run parcial ni un verde de fin de turno. */
function isGreenReview(card: Card): boolean {
  const run = card.gateRun;
  return !!run && run.status === "passed" && run.stage === "review" && !run.only;
}

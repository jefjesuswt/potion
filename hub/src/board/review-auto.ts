import type { HubBus } from "../hub-events.ts";
import type { Actor, Card } from "../protocol/index.ts";
import { isGreenReview } from "./card-rules.ts";
import { coordinatorOf, type ParentChannel, type SessionLookup } from "../coordinator/coordinator-notifier.ts";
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
  /** Para avisar al coordinador con el resultado (si sigue vivo). */
  parents: ParentChannel;
};

/**
 * Revisión automática (punto 2 de ac203f2d): cuando una tarjeta entra en review con gates en
 * verde, el hub lanza card_review con el revisor por defecto, que no puede ser el autor.
 * - El revisor por defecto sale de `reviewers` en `.potion/harness.json` (ids en orden);
 *   sin esto, la primera persona con rol revisor o verificador.
 * - Sin revisor configurado, solo avisa al coordinador (eso ya es el punto 1).
 * - El aviso dice el resultado (con quién arrancó o que hay que pedirla a mano), para que
 *   el coordinador no pida una segunda.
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
    if (!personaId) return this.notify(card, "No default reviewer: ask a review with card_review.");
    try {
      const session = this.d.review.request(card.id, personaId, HUB);
      const queued = session.state === "queued" ? " (queued: no free slot)" : "";
      this.notify(card, `Auto-review started with ${personaId}${queued}.`);
    } catch (err) {
      this.d.board.comment(card.id, `Auto-review couldn't start (${(err as Error).message}): ask a review with card_review.`, HUB);
      this.notify(card, `Auto-review couldn't start: ask a review with card_review.`);
    }
  }

  /** Aviso al coordinador (punto 1): la entrada en review con el resultado de la automática. */
  private notify(card: Card, detail: string): void {
    const coordinator = coordinatorOf(card, this.sessionsLookup(), this.d.parents);
    if (!coordinator) return;
    this.d.parents.notify(coordinator, `[potion] «${card.title}» (${card.id}) is now in review (gates passed). ${detail}`, "verdict");
  }

  /** coordinatorOf espera el SessionLookup del notifier; el registro de sesiones vale. */
  private sessionsLookup(): SessionLookup {
    const sessions = this.d.sessions;
    return { get: (id) => sessions.get(id) };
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

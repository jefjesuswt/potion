import type { HttpRoute } from "../api/http-route.ts";
import { SignedFileLinks } from "../shared/signed-file-links.ts";
import type { BoardService } from "./board-service.ts";

export const EVIDENCE_PATH = "/evidence";

export type EvidenceLinksDeps = {
  board: Pick<BoardService, "evidenceFile">;
  /** Secreto de las firmas. Si cambia (p. ej. al reiniciar el hub), los enlaces viejos dejan de valer. */
  secret: string;
  ttlMs?: number;
  now?: () => number;
};

/**
 * Enlaces firmados y con caducidad a los archivos de evidencia. La app los abre con su visor
 * (imagen, texto) o con el del sistema (video).
 */
export class EvidenceLinks {
  private readonly links: SignedFileLinks;

  constructor(d: EvidenceLinksDeps) {
    const { board, ...rest } = d;
    this.links = new SignedFileLinks({ ...rest, path: EVIDENCE_PATH, keys: ["card", "ev"], resolve: (card, ev) => board.evidenceFile(card, ev) });
  }

  link(cardId: string, evidenceId: string): { path: string; expiresAt: number } {
    return this.links.link(cardId, evidenceId);
  }

  route(): HttpRoute {
    return this.links.route();
  }
}

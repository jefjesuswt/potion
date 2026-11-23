import { basename } from "node:path";
import type { HttpRoute } from "../api/http-route.ts";
import { DomainError } from "../shared/domain-error.ts";
import { hmacHex, hmacMatches } from "../shared/hmac.ts";
import type { BoardService } from "./board-service.ts";

export const EVIDENCE_PATH = "/evidence";
const DEFAULT_TTL_MS = 15 * 60_000;

export type EvidenceLinksDeps = {
  board: Pick<BoardService, "evidenceFile">;
  /** Secreto de las firmas. Si cambia (p. ej. al reiniciar el hub), los enlaces viejos dejan de valer. */
  secret: string;
  ttlMs?: number;
  now?: () => number;
};

/**
 * Enlaces firmados y con caducidad a los archivos de evidencia. La app los abre con su visor
 * (imagen, texto) o con el del sistema (video): el reproductor no puede mandar el token del hub,
 * así que el enlace lleva una firma que solo vale para esa evidencia y hasta esa hora.
 */
export class EvidenceLinks {
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(private readonly d: EvidenceLinksDeps) {
    this.ttlMs = d.ttlMs ?? DEFAULT_TTL_MS;
    this.now = d.now ?? Date.now;
  }

  /** Ruta relativa al hub (`/evidence?...`); la app le pone delante el host con el que ya habla. */
  link(cardId: string, evidenceId: string): { path: string; expiresAt: number } {
    this.d.board.evidenceFile(cardId, evidenceId); // falla ya si no existe
    const exp = this.now() + this.ttlMs;
    const q = new URLSearchParams({ card: cardId, ev: evidenceId, exp: String(exp), sig: this.sign(cardId, evidenceId, exp) });
    return { path: `${EVIDENCE_PATH}?${q}`, expiresAt: exp };
  }

  /** GET /evidence: sirve el archivo si la firma vale y no ha caducado. Bun atiende los `Range` del video. */
  route(): HttpRoute {
    return {
      method: "GET",
      path: EVIDENCE_PATH,
      handle: (req) => {
        const q = new URL(req.url).searchParams;
        const [card, ev, exp, sig] = ["card", "ev", "exp", "sig"].map((k) => q.get(k) ?? "");
        const expiresAt = Number(exp);
        if (!card || !ev || !Number.isFinite(expiresAt) || !hmacMatches(this.d.secret, `${card}:${ev}:${expiresAt}`, sig)) {
          return new Response("Invalid signature.", { status: 403 });
        }
        if (expiresAt < this.now()) return new Response("Link expired.", { status: 410 });
        try {
          const path = this.d.board.evidenceFile(card, ev);
          return new Response(Bun.file(path), { headers: { "Content-Disposition": `inline; filename="${basename(path).replace(/"/g, "")}"` } });
        } catch (err) {
          if (err instanceof DomainError) return new Response(err.message, { status: 404 });
          throw err;
        }
      },
    };
  }

  private sign(cardId: string, evidenceId: string, exp: number): string {
    return hmacHex(this.d.secret, `${cardId}:${evidenceId}:${exp}`);
  }
}

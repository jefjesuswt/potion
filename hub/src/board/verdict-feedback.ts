import type { HubBus } from "../hub-events.ts";
import type { Card, Verdict } from "../protocol/index.ts";
import { reviewerName } from "./card-rules.ts";

/**
 * Un FAIL devuelve la tarjeta a en curso (card-rules); esto además se lo dice al worker, con el motivo y
 * la evidencia citada, para que el siguiente turno empiece por ahí sin que nadie tenga que reenviarlo.
 * Empieza por "FAIL de revisión" para que no se confunda con un fallo de gates (eso lo dice "Gate ... failed").
 */
export function verdictFeedback(bus: HubBus, tellOwner: (sessionId: string, text: string, topic: "verdict") => void): () => void {
  return bus.on(
    "verdict.submitted",
    ({ card, verdict }) => {
      if (verdict.verdict !== "FAIL" || !card.ownerSessionId || card.status !== "in_progress") return;
      if (verdict.by.kind === "session" && verdict.by.sessionId === card.ownerSessionId) return; // se lo dijo él
      tellOwner(card.ownerSessionId, rejectionPrompt(card, verdict), "verdict");
    },
    { deferred: true },
  );
}

export function rejectionPrompt(card: Card, verdict: Verdict): string {
  const cited = card.evidence.filter((e) => verdict.evidenceIds.includes(e.id)).map((e) => `- ${e.kind}: ${e.path}`);
  return [
    `FAIL de revisión (${reviewerName(verdict.by)}): la tarjeta ${card.id} «${card.title}» vuelve a en curso.`,
    `Motivo: ${verdict.reason}`,
    cited.length ? `Evidencia que señala:\n${cited.join("\n")}` : "",
    "Corrige lo señalado y pide review de nuevo con cambios nuevos: sin cambios, la vuelta a review se rechaza.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

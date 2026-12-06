import type { HubBus } from "../hub-events.ts";
import type { Card, Verdict } from "../protocol/index.ts";

/**
 * Un FAIL devuelve la tarjeta a en curso (card-rules); esto además se lo dice al worker, con el motivo y
 * la evidencia citada, para que el siguiente turno empiece por ahí sin que nadie tenga que reenviarlo.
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
    `Card ${card.id} «${card.title}» was rejected (FAIL) and is back in progress.`,
    `Reason: ${verdict.reason}`,
    cited.length ? `Evidence it points at:\n${cited.join("\n")}` : "",
    "Fix it and move the card to review again.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

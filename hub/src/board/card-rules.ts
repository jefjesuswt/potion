import type { Actor, Card, CardStatus } from "../protocol/index.ts";

export type RuleResult = { ok: true } | { ok: false; code: "transition" | "needs_pass" | "needs_human" | "needs_reason"; reason: string };

const OK: RuleResult = { ok: true };

/** Movimientos permitidos entre columnas. `blocked` se trata aparte: se entra desde cualquiera. */
const FLOW: Record<CardStatus, CardStatus[]> = {
  backlog: ["ready"],
  ready: ["backlog", "in_progress"],
  in_progress: ["ready", "review"],
  review: ["in_progress", "verified"],
  verified: ["in_progress", "done"],
  done: [],
  blocked: ["backlog", "ready", "in_progress"],
};

/**
 * Guardrails del tablero (SPEC §11). Son funciones puras: dicen si un movimiento es válido
 * y, si no, por qué, para que la UI lo explique en el momento.
 */
export function canMove(card: Card, to: CardStatus, actor: Actor, reason?: string): RuleResult {
  if (to === card.status) return OK;
  if (to === "blocked") {
    if (card.status === "done") return fail("transition", "Una tarjeta terminada no se puede bloquear.");
    return reason?.trim() ? OK : fail("needs_reason", "Para bloquear una tarjeta hay que decir por qué.");
  }
  if (!FLOW[card.status].includes(to)) {
    return fail("transition", `No se puede pasar de "${card.status}" a "${to}". Desde aquí: ${FLOW[card.status].join(", ") || "ninguna"}.`);
  }
  if (to === "verified") return hasIndependentPass(card);
  if (to === "done" && actor.kind !== "human") return fail("needs_human", "Solo tú puedes marcar una tarjeta como hecha.");
  return OK;
}

/**
 * "→ verified" exige que el último veredicto sea PASS, que lo haya dado alguien distinto
 * de la sesión owner, y que se apoye en al menos una evidencia.
 */
export function hasIndependentPass(card: Card): RuleResult {
  const last = card.verdicts.at(-1);
  if (!last || last.verdict !== "PASS") return fail("needs_pass", "Falta un veredicto PASS: el último veredicto no es PASS.");
  if (last.by.kind === "session" && last.by.sessionId === card.ownerSessionId) {
    return fail("needs_pass", "El PASS lo dio la misma sesión que hizo el trabajo. Tiene que verificarlo otra.");
  }
  if (last.evidenceIds.length === 0) return fail("needs_pass", "El PASS no tiene evidencia (test, captura, video o log).");
  return OK;
}

/** A qué columna lleva un veredicto, si corresponde moverla. */
export function statusAfterVerdict(card: Card): CardStatus | null {
  const last = card.verdicts.at(-1);
  if (!last) return null;
  if (last.verdict === "BLOCKED") return card.status === "done" ? null : "blocked";
  if (last.verdict === "FAIL") return ["review", "verified"].includes(card.status) ? "in_progress" : null;
  return card.status === "review" && hasIndependentPass(card).ok ? "verified" : null;
}

function fail(code: Exclude<RuleResult, { ok: true }>["code"], reason: string): RuleResult {
  return { ok: false, code, reason };
}

import type { Actor, Card, CardStatus } from "../protocol/index.ts";

export type RuleResult = { ok: true } | { ok: false; code: "transition" | "needs_pass" | "needs_human" | "needs_reason" | "needs_gates"; reason: string };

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
export function canMove(card: Card, to: CardStatus, actor: Actor, reason?: string, gates?: () => RuleResult): RuleResult {
  if (to === card.status) return OK;
  if (to === "blocked") {
    if (card.status === "done") return fail("transition", "A card that's done can't be blocked.");
    return reason?.trim() ? OK : fail("needs_reason", "Blocking a card needs a reason.");
  }
  if (!FLOW[card.status].includes(to)) {
    return fail("transition", `Can't move from "${card.status}" to "${to}". Allowed from here: ${FLOW[card.status].join(", ") || "none"}.`);
  }
  // "→ verified" también: si el código cambió desde que pasaron los gates, lo revisado ya no es lo que hay.
  if ((to === "review" || to === "verified") && gates) {
    const g = gates();
    if (!g.ok || to === "review") return g;
  }
  if (to === "verified") return hasIndependentPass(card);
  if (to === "done" && actor.kind !== "human") return fail("needs_human", "Only you can mark a card as done.");
  return OK;
}

/**
 * "→ verified" exige que el último veredicto sea PASS, que lo haya dado alguien distinto
 * de la sesión owner, y que se apoye en al menos una evidencia.
 */
export function hasIndependentPass(card: Card): RuleResult {
  const last = card.verdicts.at(-1);
  if (!last || last.verdict !== "PASS") return fail("needs_pass", "Needs a PASS verdict: the latest verdict isn't PASS.");
  if (last.by.kind === "session" && last.by.sessionId === card.ownerSessionId) {
    return fail("needs_pass", "The PASS came from the session that did the work. Another session has to verify it.");
  }
  if (last.evidenceIds.length === 0) return fail("needs_pass", "The PASS has no evidence (test, screenshot, video or log).");
  return OK;
}

/**
 * "→ review" en un proyecto con harness (0024): la última pasada de gates tiene que estar en verde y
 * ser del estado actual de la carpeta. Sin huella (sin git) no se puede saber si cambió: no vale.
 */
export function gatesPassed(card: Card, fingerprint: string | undefined): RuleResult {
  const run = card.gateRun;
  // Una pasada de fin de turno solo corre los gates rápidos: no basta para review.
  if (!run || run.status !== "passed" || run.stage === "turn") return fail("needs_gates", "The project's gates (.potion/harness.json) have to pass before review.");
  if (run.only) return fail("needs_gates", `Only "${run.only}" was re-run. All the gates have to pass before review.`);
  if (!fingerprint || run.fingerprint !== fingerprint) return fail("needs_gates", "The code changed after the gates passed. They have to run again.");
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

import type { Actor, Card, CardStatus } from "../protocol/index.ts";

export type RuleResult = { ok: true } | { ok: false; code: "transition" | "needs_pass" | "needs_human" | "needs_reason" | "needs_gates"; reason: string };

const OK: RuleResult = { ok: true };

/** Movimientos permitidos entre columnas. `blocked` se trata aparte: se entra desde cualquiera. */
const FLOW: Record<CardStatus, CardStatus[]> = {
  backlog: ["ready"],
  ready: ["backlog", "in_progress"],
  in_progress: ["ready", "review"],
  review: ["in_progress", "verified", "done"],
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
  if (to === "verified") {
    const pass = hasIndependentPass(card);
    if (!pass.ok) return pass;
  }
  // review → done directo: el humano confirma con su clic; no exige captura ni huella al día.
  if (to === "done" && card.status === "review") {
    return canDirectDone(card, actor);
  }
  // "→ verified" también: si el código cambió desde que pasaron los gates, lo revisado ya no es lo que hay.
  if ((to === "review" || to === "verified") && gates) {
    const g = gates();
    if (!g.ok && !gateWaived(g, to, actor)) return g;
  }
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
  // Con feature map hay pantalla: un build verde no prueba que se vea bien. Tú (humano) puedes saltártelo.
  const cited = card.evidence.filter((e) => last.evidenceIds.includes(e.id));
  if (card.feature && last.by.kind !== "human" && !cited.some((e) => e.kind === "screenshot" || e.kind === "video")) {
    return fail("needs_pass", `The card has a feature map (${card.feature}): the PASS has to cite a screenshot or video of the real app.`);
  }
  return OK;
}

/**
 * review → done directo: el actor es humano y el último veredicto es PASS de una
 * sesión distinta del owner, con al menos una evidencia. El clic del humano es la
 * verificación: no exige captura del feature map ni huella de gates al día.
 */
export function canDirectDone(card: Card, actor: Actor): RuleResult {
  if (actor.kind !== "human") return fail("needs_human", "Only you can mark a card as done.");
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
 * Excepción (0321b293): un humano que lleva a "verified" no exige la huella al día —al fusionar el PR
 * HEAD avanza y la huella vieja bloquearía para siempre—. Basta con que los gates pasaran alguna vez.
 * Para las sesiones no cambia nada: un PASS de agente sobre código cambiado se queda en review.
 */
export function gatesPassed(card: Card, fingerprint: string | undefined, actor?: Actor, to?: CardStatus): RuleResult {
  const run = card.gateRun;
  // Una pasada de fin de turno solo corre los gates rápidos: no basta para review.
  if (!run || run.status !== "passed" || run.stage === "turn") return fail("needs_gates", "The project's gates (.potion/harness.json) have to pass before review.");
  if (run.only) return fail("needs_gates", `Only "${run.only}" was re-run. All the gates have to pass before review.`);
  if (actor?.kind === "human" && to === "verified") return OK;
  if (!fingerprint || run.fingerprint !== fingerprint) return fail("needs_gates", "The code changed after the gates passed. They have to run again.");
  return OK;
}

/**
 * Verde de verdad al entrar en review: pasada completa de review, no un re-run parcial
 * (`only`) ni un verde de fin de turno (`stage: "turn"`). Lo usan el aviso al coordinador
 * y la revisión automática (regla 1 de CLAUDE.md: un solo sitio).
 */
export function isGreenReview(card: Card): boolean {
  const run = card.gateRun;
  return !!run && run.status === "passed" && run.stage === "review" && !run.only;
}

/**
 * Sin harness los gates dicen `needs_human`: nada ejecutó el código. Se puede pedir review (el revisor
 * opina igual), pero solo una persona da la tarjeta por verificada: un PASS de un LLM no basta.
 */
export function gateWaived(g: RuleResult, to: CardStatus, actor: Actor): boolean {
  return !g.ok && g.code === "needs_human" && (to === "review" || actor.kind === "human");
}

/** Quién firma un veredicto o actúa: la persona de la sesión, o el humano. */
export function reviewerName(by: Actor): string {
  return by.kind === "session" ? by.personaId : "human";
}

/**
 * Un FAIL sin atender bloquea la vuelta a review mientras la huella del trabajo (la de los
 * gates, 0024) no cambie desde ese FAIL: el worker no puede tomar el FAIL por un aviso viejo
 * de gates y volver a pedir review sin tocar nada. Solo bloquea cuando se puede probar que no
 * hubo cambios (ambas huellas definidas e iguales); si no se sabe, decide la regla de gates.
 */
export function unaddressedFail(card: Card, fingerprint: string | undefined): RuleResult {
  const lastFail = [...card.verdicts].reverse().find((v) => v.verdict === "FAIL");
  if (!lastFail) return OK;
  const failFp = lastFail.fingerprint ?? card.gateRun?.fingerprint;
  if (fingerprint !== undefined && failFp !== undefined && failFp === fingerprint) {
    return fail("needs_gates", `Hay un FAIL de ${reviewerName(lastFail.by)} sin atender (${lastFail.id}): cambia algo antes de volver a review.`);
  }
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

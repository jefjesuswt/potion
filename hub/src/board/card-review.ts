import type { HubBus } from "../hub-events.ts";
import type { Actor, Card, SessionSummary, Verdict } from "../protocol/index.ts";
import { jsonObjects } from "../shared/json-objects.ts";
import type { BoardService } from "./board-service.ts";
import { BoardError } from "./board-service.ts";
import { reviewMaterial, type ChangesSource } from "./review-material.ts";

/** Lo que la revisión necesita de las sesiones: lanzar la del revisor y saber dónde trabajó el autor. */
export type ReviewSessions = {
  start(input: { personaId: string; projectDir: string; title: string; text: string; startedBy: "review" }, actor: Actor): SessionSummary;
  projectDir(sessionId: string): string;
};

type Review = { cardId: string; personaId: string; texts: string[] };

export type ReviewAnswer = { verdict: Verdict["verdict"]; reason: string; evidenceIds: string[] };

/**
 * Pide a una persona que revise una tarjeta en "review" y convierte su respuesta en un veredicto.
 * Es para los revisores sin herramientas del hub (opencode, 0009): no pueden llamar a `verdict_submit`,
 * así que acaban su respuesta con un JSON y el hub lo registra en su nombre (como su sesión). Si el
 * revisor sí tiene herramientas y ya dio el veredicto él mismo, no se duplica.
 *
 * Es una sesión normal: se ve en la app y se le puede insistir; cada turno que acaba se vuelve a mirar
 * hasta que haya veredicto.
 */
export class CardReview {
  // ponytail: en memoria; si el hub se reinicia a mitad de revisión, el veredicto se da a mano.
  private readonly pending = new Map<string, Review>();

  constructor(private readonly d: { board: BoardService; sessions: ReviewSessions; git: ChangesSource; bus: HubBus }) {}

  start(): () => void {
    return this.d.bus.on(
      "session.event",
      ({ sessionId, event }) => {
        const review = this.pending.get(sessionId);
        if (!review) return;
        if (event.kind === "text") review.texts.push(event.text);
        if (event.kind === "turn_end") this.settle(sessionId, review, review.texts.splice(0).join("\n"));
      },
      { deferred: true },
    );
  }

  request(cardId: string, personaId: string, actor: Actor): SessionSummary {
    const card = this.d.board.get(cardId);
    if (card.status !== "review") throw new BoardError("transition", "Only a card in Review can be reviewed.");
    // En la carpeta del autor (su worktree): ahí están el cambio y la evidencia. opencode rechaza leer
    // fuera de su carpeta en una ejecución sin nadie que conteste, y el revisor se quedaba sin verlos.
    const projectDir = card.ownerSessionId ? this.d.sessions.projectDir(card.ownerSessionId) : card.projectDir;
    const session = this.d.sessions.start(
      { personaId, projectDir, title: `Review: ${card.title}`, startedBy: "review", text: reviewPrompt(card, reviewMaterial(card, projectDir, this.d.git)) },
      actor,
    );
    this.pending.set(session.id, { cardId, personaId: session.personaId, texts: [] });
    return session;
  }

  /** Ya hay una revisión en marcha para esta tarjeta (evita duplicados del auto-review). */
  hasPending(cardId: string): boolean {
    for (const review of this.pending.values()) if (review.cardId === cardId) return true;
    return false;
  }

  private settle(sessionId: string, review: Review, text: string): void {
    const { cardId, personaId } = review;
    const card = this.d.board.list().find((c) => c.id === cardId); // pudo borrarse mientras revisaba
    const by = { kind: "session", sessionId, personaId } as const;
    if (!card) return void this.pending.delete(sessionId);
    if (card.verdicts.some((v) => v.by.kind === "session" && v.by.sessionId === sessionId)) return void this.pending.delete(sessionId);
    const answer = parseReview(text, card);
    if (!answer) {
      this.d.board.comment(cardId, `The reviewer didn't end with a verdict, so none was recorded. Ask it again from its session.`, by);
      return;
    }
    this.d.board.submitVerdict(cardId, answer, by);
    this.pending.delete(sessionId);
  }
}

/** Lo que recibe el revisor: la tarjeta, el material (feature map, diff y evidencia, ya dentro) y el formato. */
export function reviewPrompt(card: Card, material: string): string {
  return [
    `Revisa la tarjeta ${card.id} «${card.title}» del tablero. Tú no hiciste el trabajo: no lo cambies.`,
    `## Qué se pidió\n${card.body.trim() || "(sin descripción)"}`,
    gatesOf(card),
    material,
    card.comments.length ? `## Últimos comentarios\n${card.comments.slice(-5).map((c) => `- ${c.text}`).join("\n")}` : "",
    "## Cómo",
    "Todo lo que necesitas está arriba: no ejecutes comandos ni abras archivos. Si compila y pasa los tests ya lo dicen los gates: no lo repitas ni lo pongas en duda. Tú juzgas lo que un comando no ve: si el diff hace lo pedido, legibilidad y diseño, casos borde que ningún test cubre, y coherencia con el feature map y docs/SPEC.md. De capturas y videos solo tienes el nombre: cuentan como indicio, no como prueba. PASS si cumple lo pedido sin problemas de eso; FAIL si algo de eso falla o falta (di qué); BLOCKED si no se puede juzgar con esto.",
    "## Formato",
    'Termina tu respuesta con un objeto JSON, sin nada después: {"verdict":"PASS"|"FAIL"|"BLOCKED","reason":"una o dos frases","evidenceIds":["ids de la evidencia en que te apoyas"]}',
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Lo que ya probaron los gates (0024), para que el revisor no lo repita. Sin harness, se dice. */
function gatesOf(card: Card): string {
  const run = card.gateRun;
  if (!run) return "## Gates\nEl proyecto no tiene gates (.potion/harness.json): nada probó que compile; tenlo en cuenta.";
  const head = run.head ? ` (commit ${run.head.slice(0, 7)}${run.dirty ? ", con cambios sin confirmar: no es exactamente el PR" : ": compáralo con el PR"})` : "";
  return `## Gates (${run.status})${head}\n${run.steps.map((s) => `- ${s.name}: ${s.status}`).join("\n")}`;
}

/**
 * El último JSON válido de la respuesta. Las evidencias que no son de la tarjeta se descartan. Si no
 * nombra ninguna válida, el veredicto va sin evidencia: un PASS así no verifica (hasIndependentPass).
 */
export function parseReview(text: string, card: Card): ReviewAnswer | null {
  const known = new Set(card.evidence.map((e) => e.id));
  for (const raw of jsonObjects(text).reverse()) {
    try {
      const j = JSON.parse(raw) as { verdict?: unknown; reason?: unknown; evidenceIds?: unknown };
      if (j.verdict !== "PASS" && j.verdict !== "FAIL" && j.verdict !== "BLOCKED") continue;
      const reason = typeof j.reason === "string" && j.reason.trim() ? j.reason.trim() : `${j.verdict} (no reason given)`;
      const named = Array.isArray(j.evidenceIds) ? j.evidenceIds.filter((id): id is string => typeof id === "string" && known.has(id)) : [];
      return { verdict: j.verdict, reason, evidenceIds: named };
    } catch {
      // probar el anterior
    }
  }
  return null;
}

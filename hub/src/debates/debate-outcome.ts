import type {
  Actor,
  Debate,
  DebateGoal,
  DebateOutcomeDraft,
  DebateTurn,
  SessionEvent,
  SessionSummary,
} from "../protocol/index.ts";
import { jsonObjects } from "../shared/json-objects.ts";
import {
  DebateError,
  goalPromptBlock,
  outcomeSchemaPrompt,
  resolveModerator,
  validateOutcomeDraft,
  type DraftValidation,
} from "./debate-goal.ts";
import { applyDebateOutcome, type CardCreator } from "./debate-outcome-apply.ts";
import { transcript, type Member } from "./debate-prompts.ts";

export type OutcomeSessionApi = {
  start(input: { personaId: string; projectDir?: string; title: string; text: string; startedBy: "debate" }, actor: Actor): SessionSummary;
  /** Un aviso de Potion a una sesión del debate (su turno, el borrador): se encola. */
  notify(sessionId: string, text: string): void;
};

type DraftingEntry = {
  debateId: string;
  moderatorId: string;
  attempt: number;
  texts: string[];
};

export type OutcomeCoordinatorDeps = {
  sessions: OutcomeSessionApi;
  debate(id: string): Debate | undefined;
  projectDir(id: string): string | undefined;
  changed(d: Debate): void;
  cards?: CardCreator;
  now: () => number;
};

/**
 * Ciclo de vida del resultado de un debate (docs/decisions/0047):
 * redactar en la sesión del moderador, validar JSON (con 1 reintento), editar, aprobar/descartar,
 * reintentar tras descartar/fallar y marcar `failed` al reiniciar en `drafting`.
 */
export class DebateOutcomeCoordinator {
  private readonly drafting = new Map<string, DraftingEntry>();

  constructor(private readonly d: OutcomeCoordinatorDeps) {}

  begin(debate: Debate, members: Member[], seen: Record<string, number>, actor: Actor): void {
    if (debate.goal.kind === "free") return;
    this.cancel(debate.id);
    if (!members.length) {
      debate.outcome = { status: "failed", error: "Debate personas no longer exist.", moderatorId: debate.moderatorId ?? debate.personaIds[0]!, updatedAt: this.d.now() };
      this.d.changed(debate);
      return;
    }
    const moderatorId = resolveModerator(members, debate.moderatorId);
    debate.moderatorId = moderatorId;
    debate.outcome = { status: "drafting", moderatorId, updatedAt: this.d.now() };
    const existingSession = debate.sessionIds[moderatorId];
    const since = existingSession
      ? debate.turns.slice(seen[moderatorId] ?? 0).filter((t) => t.personaId !== moderatorId)
      : debate.turns;
    const prompt = draftPrompt(debate, debate.goal, members, since, Boolean(existingSession));

    try {
      if (existingSession) {
        this.drafting.set(existingSession, { debateId: debate.id, moderatorId, attempt: 1, texts: [] });
        this.d.sessions.notify(existingSession, prompt);
      } else {
        const s = this.d.sessions.start(
          { personaId: moderatorId, projectDir: this.d.projectDir(debate.id), title: `Debate: ${debate.topic.slice(0, 60)}`, text: prompt, startedBy: "debate" },
          actor,
        );
        debate.sessionIds[moderatorId] = s.id;
        this.drafting.set(s.id, { debateId: debate.id, moderatorId, attempt: 1, texts: [] });
      }
      seen[moderatorId] = debate.turns.length;
    } catch (err) {
      this.cancel(debate.id);
      debate.outcome = { status: "failed", error: err instanceof Error ? err.message : String(err), moderatorId, updatedAt: this.d.now() };
    }
    this.d.changed(debate);
  }

  update(debate: Debate, draft: DebateOutcomeDraft): void {
    const goal = requireGoal(debate);
    if (debate.outcome?.status !== "proposed") throw new DebateError("not_pending", "Outcome can only be edited while proposed.");
    const v = validateOutcomeDraft(goal, draft);
    if (!v.ok) throw new DebateError("invalid", v.error);
    debate.outcome = { ...debate.outcome, draft: v.draft, updatedAt: this.d.now() };
    this.d.changed(debate);
  }

  resolve(debate: Debate, decision: "approve" | "discard"): void {
    const goal = requireGoal(debate);
    if (debate.outcome?.status !== "proposed") throw new DebateError("not_pending", "There is no proposed outcome to resolve.");
    if (decision === "discard") {
      debate.outcome = { ...debate.outcome, status: "discarded", updatedAt: this.d.now() };
      this.d.changed(debate);
      return;
    }
    const v = validateOutcomeDraft(goal, debate.outcome.draft);
    if (!v.ok) throw new DebateError("invalid", v.error);
    // Aplica antes de cambiar el estado: si falla (p. ej. falta carpeta), la propuesta sigue en `proposed`.
    const applied = applyDebateOutcome(goal, v.draft, { projectDir: this.d.projectDir(debate.id), cards: this.d.cards });
    debate.outcome = { ...debate.outcome, status: "approved", applied, updatedAt: this.d.now() };
    this.d.changed(debate);
  }

  redraft(debate: Debate, members: Member[], seen: Record<string, number>, actor: Actor): void {
    requireGoal(debate);
    if (debate.status !== "closed") throw new DebateError("invalid", "Close the debate before drafting the result.");
    if (!debate.outcome || (debate.outcome.status !== "discarded" && debate.outcome.status !== "failed")) {
      throw new DebateError("invalid", "Outcome can only be redrafted from discarded or failed.");
    }
    this.begin(debate, members, seen, actor);
  }

  /** Al reiniciar el hub, un resultado que se estaba redactando queda en `failed`. */
  recoverOnRestart(debate: Debate): boolean {
    if (debate.outcome?.status !== "drafting") return false;
    debate.outcome = { ...debate.outcome, status: "failed", error: "The hub restarted while drafting", updatedAt: this.d.now() };
    return true;
  }

  onSessionEvent(sessionId: string, event: SessionEvent): boolean {
    const entry = this.drafting.get(sessionId);
    if (!entry) return false;
    if (event.kind === "text") entry.texts.push(event.text);
    if (event.kind === "turn_end") {
      this.drafting.delete(sessionId);
      this.settle(sessionId, entry, entry.texts.join("\n").trim(), event.outcome !== "success");
    }
    return true;
  }

  cancel(debateId: string): void {
    for (const [sid, entry] of this.drafting) if (entry.debateId === debateId) this.drafting.delete(sid);
  }

  private settle(sessionId: string, entry: DraftingEntry, raw: string, turnFailed: boolean): void {
    const debate = this.d.debate(entry.debateId);
    if (!debate || debate.status !== "closed" || debate.goal.kind === "free" || debate.outcome?.status !== "drafting") return;
    if (turnFailed && !raw) {
      debate.outcome = { status: "failed", raw, error: "Moderator session failed before producing a result.", moderatorId: entry.moderatorId, updatedAt: this.d.now() };
      return this.d.changed(debate);
    }
    const result = extractOutcomeJson(debate.goal, raw);
    if (result.ok) {
      debate.outcome = { status: "proposed", draft: result.draft, moderatorId: entry.moderatorId, updatedAt: this.d.now() };
      return this.d.changed(debate);
    }
    if (entry.attempt === 1) {
      try {
        this.drafting.set(sessionId, { ...entry, attempt: 2, texts: [] });
        this.d.sessions.notify(sessionId, retryDraftPrompt(debate.goal, result.error));
        return;
      } catch (err) {
        this.drafting.delete(sessionId);
        debate.outcome = { status: "failed", raw, error: err instanceof Error ? err.message : String(err), moderatorId: entry.moderatorId, updatedAt: this.d.now() };
        return this.d.changed(debate);
      }
    }
    debate.outcome = { status: "failed", raw, error: result.error, moderatorId: entry.moderatorId, updatedAt: this.d.now() };
    this.d.changed(debate);
  }
}

function requireGoal(debate: Debate): DebateGoal {
  if (debate.goal.kind === "free") throw new DebateError("invalid", "Free debates don't have an outcome.");
  return debate.goal;
}

/** Extrae el último bloque JSON válido de la respuesta (con o sin vallas ```json) y lo valida contra el tipo. */
export function extractOutcomeJson(goal: DebateGoal, text: string): DraftValidation {
  const candidates = jsonObjects(text).reverse();
  if (candidates.length === 0) return { ok: false, error: "Expected a single JSON object matching the schema." };
  let lastError = "Invalid JSON object.";
  for (const raw of candidates) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      lastError = `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`;
      continue;
    }
    const validated = validateOutcomeDraft(goal, parsed);
    if (validated.ok) return validated;
    lastError = validated.error;
  }
  return { ok: false, error: lastError };
}

export function draftPrompt(debate: Debate, goal: DebateGoal, members: Member[], turns: DebateTurn[], hasSession: boolean): string {
  const history = transcript(turns, members, hasSession ? "## Lo dicho desde tu último turno" : "## Debate completo");
  return [
    "El debate se ha cerrado. Eres el moderador encargado de redactar el resultado final.",
    !hasSession ? `## Tema\n${debate.topic.trim()}` : "",
    goalPromptBlock(goal),
    history,
    "Responde con **un solo bloque JSON** válido y nada más (sin explicación fuera del JSON). No ejecutes comandos ni cambies archivos.",
    outcomeSchemaPrompt(goal),
  ].filter(Boolean).join("\n\n");
}

export function retryDraftPrompt(goal: DebateGoal, error: string): string {
  return [
    `El JSON anterior no pasó la validación: ${error}`,
    "Devuelve **un solo bloque JSON** corregido que cumpla exactamente el esquema, sin texto adicional.",
    outcomeSchemaPrompt(goal),
  ].join("\n\n");
}

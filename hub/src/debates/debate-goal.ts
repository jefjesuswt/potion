import {
  CardsDraft,
  ChooseDraft,
  DebateGoal,
  DecisionDraft,
  RisksDraft,
  type DebateOutcomeDraft,
  type StoredDebateGoal,
} from "../protocol/debate.ts";
import { DomainError } from "../shared/domain-error.ts";
import { formatIssues } from "../shared/format-issues.ts";

export class DebateError extends DomainError {}

export const COORDINATOR_ROLE = "coordinador";

/** Objetivos que escriben artefactos en un proyecto (decisión en docs/ o tarjetas en el tablero). */
export function needsProjectDir(goal: StoredDebateGoal): boolean {
  return goal.kind === "decision" || goal.kind === "cards";
}

/** Valida el objetivo de `debate.start` (nunca `free`) y exige `projectDir` si el tipo lo necesita. */
export function parseDebateGoal(input: unknown, projectDir?: string): DebateGoal {
  const parsed = DebateGoal.safeParse(input);
  if (!parsed.success) throw new DebateError("invalid", formatIssues(parsed.error));
  if (needsProjectDir(parsed.data) && !projectDir?.trim()) {
    throw new DebateError("invalid", "This goal needs a project folder");
  }
  return parsed.data;
}

/** Comprueba que `moderatorId`, si se indica, pertenece a las personas del debate. */
export function validateModerator(personaIds: string[], moderatorId?: string): void {
  if (moderatorId !== undefined && !personaIds.includes(moderatorId)) {
    throw new DebateError("invalid", "Moderator must be one of the debate personas.");
  }
}

/** Quien redacta el resultado: el coordinador si está, si no `moderatorId`, y si no la primera persona. */
export function resolveModerator(members: { id: string; role: string }[], moderatorId?: string): string {
  const coordinator = members.find((m) => m.role === COORDINATOR_ROLE);
  if (coordinator) return coordinator.id;
  if (moderatorId && members.some((m) => m.id === moderatorId)) return moderatorId;
  return members[0]!.id;
}

export type DraftValidation = { ok: true; draft: DebateOutcomeDraft } | { ok: false; error: string };

/** Valida un borrador de resultado contra el esquema concreto del tipo de objetivo. */
export function validateOutcomeDraft(goal: DebateGoal, raw: unknown): DraftValidation {
  switch (goal.kind) {
    case "choose": {
      const r = ChooseDraft.safeParse(raw);
      if (!r.success) return { ok: false, error: formatIssues(r.error) };
      if (r.data.winner >= goal.options.length) {
        return { ok: false, error: `winner: must be an option index between 0 and ${goal.options.length - 1}` };
      }
      return { ok: true, draft: r.data };
    }
    case "decision": {
      const r = DecisionDraft.safeParse(raw);
      return r.success ? { ok: true, draft: r.data } : { ok: false, error: formatIssues(r.error) };
    }
    case "cards": {
      const r = CardsDraft.safeParse(raw);
      return r.success ? { ok: true, draft: r.data } : { ok: false, error: formatIssues(r.error) };
    }
    case "risks": {
      const r = RisksDraft.safeParse(raw);
      return r.success ? { ok: true, draft: r.data } : { ok: false, error: formatIssues(r.error) };
    }
  }
}

/** Bloque de objetivo que va delante del tema en el prompt de apertura (vacío para debates `free`). */
export function goalPromptBlock(goal: StoredDebateGoal): string {
  switch (goal.kind) {
    case "free":
      return "";
    case "choose": {
      const options = goal.options.map((opt, i) => `${i + 1}. ${opt}`).join("\n");
      return `## Objetivo\nObjetivo: elegir una opción para «${goal.question}». Cada aportación tiene que acercar al grupo a ese resultado.\n\nOpciones:\n${options}`;
    }
    case "decision":
      return `## Objetivo\nObjetivo: redactar una decisión de diseño sobre «${goal.question}» (contexto, decisión y consecuencias). Cada aportación tiene que acercar al grupo a ese resultado.`;
    case "cards":
      return `## Objetivo\nObjetivo: definir de 1 a 8 tarjetas concretas (con criterio de aceptación) para «${goal.question}». Cada aportación tiene que acercar al grupo a ese resultado.`;
    case "risks":
      return `## Objetivo\nObjetivo: identificar riesgos (con gravedad y mitigación) y preguntas abiertas sobre «${goal.question}». Cada aportación tiene que acercar al grupo a ese resultado.`;
  }
}

/** Descripción del bloque JSON que el moderador debe devolver al redactar el resultado. */
export function outcomeSchemaPrompt(goal: DebateGoal): string {
  switch (goal.kind) {
    case "choose": {
      const indices = goal.options.map((opt, i) => `${i} = "${opt}"`).join(", ");
      return [
        `Esquema JSON (winner es el índice base 0 de la opción ganadora: ${indices}):`,
        '{"winner": 0, "reasons": ["motivo concreto"], "rejected": [{"option": "opción descartada", "why": "por qué"}]}',
      ].join("\n");
    }
    case "decision":
      return [
        "Esquema JSON:",
        '{"title": "título breve", "context": "contexto del problema", "decision": "qué se decide", "consequences": ["consecuencia 1"]}',
      ].join("\n");
    case "cards":
      return [
        "Esquema JSON (entre 1 y 8 tarjetas; incluye el criterio de aceptación en body):",
        '{"cards": [{"title": "título de tarjeta", "body": "descripción y criterio de aceptación"}]}',
      ].join("\n");
    case "risks":
      return [
        'Esquema JSON (severity: "low", "medium" o "high"):',
        '{"items": [{"risk": "riesgo", "severity": "high", "mitigation": "mitigación"}], "openQuestions": ["pregunta abierta"]}',
      ].join("\n");
  }
}

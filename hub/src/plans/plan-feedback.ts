import type { PlanComment } from "../protocol/index.ts";

const QUOTE_MAX = 1200;

/** Cita un bloque en markdown (`> …` en cada línea), recortado si es muy largo. */
export function quoteBlock(text: string): string {
  const t = text.trim();
  const clipped = t.length > QUOTE_MAX ? `${t.slice(0, QUOTE_MAX)}…` : t;
  return clipped
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

export type FeedbackInput = {
  comments: PlanComment[];
  message?: string;
  /** Si la última versión la escribió el usuario, su texto completo: el agente parte de ahí. */
  userEdit?: { version: number; text: string };
};

/**
 * El mensaje del deny de "Pedir cambios": lo lee el agente, que sigue en plan mode y vuelve a
 * llamar a ExitPlanMode con el plan revisado.
 */
export function buildChangeRequest({ comments, message, userEdit }: FeedbackInput): string {
  const parts = ["The user reviewed your plan and asked for changes. Revise the plan and call ExitPlanMode again with the whole updated plan."];
  const general = message?.trim();
  if (general) parts.push(`General feedback:\n${general}`);
  const ordered = [...comments].sort((a, b) => a.version - b.version || a.block - b.block || a.createdAt - b.createdAt);
  if (ordered.length) {
    parts.push(
      ordered
        .map((c, i) => `Comment ${i + 1} (plan v${c.version}, block ${c.block + 1}):\n${quoteBlock(c.quote)}\n\n${c.text.trim()}`)
        .join("\n\n"),
    );
  }
  if (userEdit) parts.push(`The user edited the plan (v${userEdit.version}). Start from their version:\n\n${userEdit.text.trim()}`);
  return parts.join("\n\n");
}

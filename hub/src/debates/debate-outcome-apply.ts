import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  CardsDraft,
  ChooseDraft,
  DebateGoal,
  DebateOutcomeApplied,
  DebateOutcomeDraft,
  DecisionDraft,
  RisksDraft,
} from "../protocol/debate.ts";
import { DebateError } from "./debate-goal.ts";

export type CardCreator = {
  create(input: { projectDir: string; title: string; body: string }): { id: string };
};

export type ApplyOutcomeContext = {
  projectDir?: string;
  cards?: CardCreator;
};

/** Aplica el borrador aprobado según el tipo de objetivo. Si falla, lanza error sin tocar el debate. */
export function applyDebateOutcome(goal: DebateGoal, draft: DebateOutcomeDraft, ctx: ApplyOutcomeContext): DebateOutcomeApplied {
  switch (goal.kind) {
    case "decision":
      return applyDecision(draft as DecisionDraft, ctx.projectDir);
    case "cards":
      return applyCards(draft as CardsDraft, ctx.projectDir, ctx.cards);
    case "choose":
      return applyChoose(draft as ChooseDraft);
    case "risks":
      return applyRisks(draft as RisksDraft);
  }
}

/** Escribe `docs/decisions/NNNN-<slug>.md` en el proyecto con el siguiente número libre, sin sobrescribir ni hacer commit. */
export function applyDecision(draft: DecisionDraft, projectDir?: string): { path: string } {
  const dir = requireProjectDir(projectDir);
  const decisionsDir = join(dir, "docs", "decisions");
  mkdirSync(decisionsDir, { recursive: true });
  const existing = readdirSync(decisionsDir);
  const maxNum = existing.reduce((max, name) => {
    const m = /^(\d+)/.exec(name);
    return m ? Math.max(max, Number.parseInt(m[1]!, 10)) : max;
  }, 0);

  const slug = slugify(draft.title);
  let next = maxNum + 1;
  let num = formatNumber(next);
  let fileName = `${num}-${slug}.md`;
  while (existing.some((f) => f.startsWith(`${num}-`)) || existsSync(join(decisionsDir, fileName))) {
    next += 1;
    num = formatNumber(next);
    fileName = `${num}-${slug}.md`;
  }

  const consequences = draft.consequences.length
    ? draft.consequences.map((c) => (c.startsWith("- ") ? c : `- ${c}`)).join("\n")
    : "-";
  const content = [
    `# ${num} · ${draft.title.trim()}`,
    "",
    "## Contexto",
    draft.context.trim(),
    "",
    "## Decisión",
    draft.decision.trim(),
    "",
    "## Consecuencias",
    consequences,
    "",
  ].join("\n");

  try {
    writeFileSync(join(decisionsDir, fileName), content, { flag: "wx", encoding: "utf8" });
  } catch (err) {
    throw new DebateError("invalid_path", `Couldn't write decision file: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { path: `docs/decisions/${fileName}` };
}

/** Crea cada tarjeta del borrador en el Backlog usando el mismo servicio que `card.create`. */
export function applyCards(draft: CardsDraft, projectDir: string | undefined, cards?: CardCreator): { cardIds: string[] } {
  const dir = requireProjectDir(projectDir);
  if (!cards) throw new DebateError("unavailable", "Board service is not available.");
  const cardIds = draft.cards.map((c) => cards.create({ projectDir: dir, title: c.title, body: c.body }).id);
  return { cardIds };
}

/** `choose` no escribe archivos ni tarjetas: el resultado queda guardado en el debate. */
export function applyChoose(_draft: ChooseDraft): { saved: true } {
  return { saved: true };
}

/** `risks` no escribe archivos ni tarjetas: el resultado queda guardado en el debate. */
export function applyRisks(_draft: RisksDraft): { saved: true } {
  return { saved: true };
}

/** Slug ASCII en minúsculas separado por guiones para nombres de archivo de decisiones. */
export function slugify(title: string): string {
  const clean = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return clean || "decision";
}

function formatNumber(n: number): string {
  return String(n).padStart(4, "0");
}

function requireProjectDir(projectDir?: string): string {
  if (!projectDir?.trim()) throw new DebateError("invalid_path", "This goal needs a project folder");
  if (!existsSync(projectDir) || !statSync(projectDir).isDirectory()) {
    throw new DebateError("invalid_path", `Project folder does not exist: ${projectDir}`);
  }
  return projectDir;
}

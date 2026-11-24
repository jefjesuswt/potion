import { z } from "zod";

/** Una variante de `soul.md` que compite en un eval a ciegas. */
export const SoulVariant = z.object({
  label: z.string().min(1),
  soul: z.string(),
});
export type SoulVariant = z.infer<typeof SoulVariant>;

export const EvalOutcome = z.enum(["success", "error", "interrupted", "timeout"]);
export type EvalOutcome = z.infer<typeof EvalOutcome>;

export const VariantScore = z.object({
  label: z.string(),
  score: z.number(),
  reason: z.string(),
  output: z.string(),
  outcome: EvalOutcome,
});
export type VariantScore = z.infer<typeof VariantScore>;

/** Resultado persistido de un eval a ciegas entre dos variantes de `soul.md` (`<home>/evals/<id>.json`). */
export const EvalResult = z.object({
  id: z.string(),
  createdAt: z.number(),
  basePersonaId: z.string().optional(),
  judgePersonaId: z.string().optional(),
  task: z.string(),
  rubric: z.string(),
  scores: z.array(VariantScore),
  winner: z.string(),
  /** Qué etiqueta neutra vio el juez para cada variante (para auditar el ciego). */
  blindMapping: z.record(z.string(), z.string()),
  judgeRaw: z.string(),
});
export type EvalResult = z.infer<typeof EvalResult>;

export const EvalMessages = {
  /** Compara dos variantes de `soul.md` a ciegas con una tarea y una rúbrica. */
  "evals.run": z.object({
    task: z.string().min(1),
    files: z.record(z.string(), z.string()).optional(),
    basePersonaId: z.string().min(1),
    variants: z.array(SoulVariant).length(2),
    judgePersonaId: z.string().min(1),
    rubric: z.string().min(1),
  }),
  /** Lista las últimas corridas guardadas en `<home>/evals/*.json` (opcionalmente filtradas por persona). */
  "evals.list": z.object({ personaId: z.string().optional() }),
} as const;

export type EvalRequest = z.infer<(typeof EvalMessages)["evals.run"]>;

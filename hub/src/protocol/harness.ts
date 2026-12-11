import { z } from "zod";
import { GateStage, GateStep } from "./board.ts";

/**
 * Un comando de verificación: cadena (shell del sistema) o lista de argumentos. `cwd` es relativa al proyecto.
 * `on`: en qué etapas corre. Al pedir review corren todos; con "turn" corre además al acabar cada turno del
 * worker, para que los rápidos (typecheck, unit) le devuelvan el error sin esperar a la review.
 */
export const Gate = z.object({
  name: z.string().min(1),
  run: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
  cwd: z.string().optional(),
  timeoutSec: z.number().int().positive().max(3600).default(600),
  on: z.array(GateStage).min(1).default(["review"]),
});
export type Gate = z.infer<typeof Gate>;

/** `.potion/harness.json` (docs/decisions/0024): lo que tiene que pasar antes de que una tarjeta llegue a review. */
export const Harness = z.object({
  gates: z.array(Gate).min(1),
  /**
   * Revisores por defecto (ids de persona, en orden) para la revisión automática al entrar en
   * review con gates en verde: el hub lanza card_review con el primero que no sea el autor.
   * Sin esto, se usan las personas con rol revisor/verificador.
   */
  reviewers: z.array(z.string().min(1)).optional(),
});
export type Harness = z.infer<typeof Harness>;

/** Resultado de probar un harness sin tarjeta (`harness.run`). */
export const HarnessRunResult = z.object({ passed: z.boolean(), steps: z.array(GateStep) });
export type HarnessRunResult = z.infer<typeof HarnessRunResult>;

/** Un punto del chequeo de salud de un repo: qué se busca, si está y dónde (o qué falta). */
export const HealthCheck = z.object({
  id: z.enum(["harness", "lint", "tests", "featureMap", "ci"]),
  label: z.string(),
  ok: z.boolean(),
  detail: z.string(),
});
export type HealthCheck = z.infer<typeof HealthCheck>;

/** `fs.health`: lo que tiene el repo para verificarse solo (capas 2 y 3) y su stack. */
export const RepoHealth = z.object({ dir: z.string(), stack: z.array(z.string()), checks: z.array(HealthCheck) });
export type RepoHealth = z.infer<typeof RepoHealth>;

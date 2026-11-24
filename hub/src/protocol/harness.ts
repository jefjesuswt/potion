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
export const Harness = z.object({ gates: z.array(Gate).min(1) });
export type Harness = z.infer<typeof Harness>;

/** Resultado de probar un harness sin tarjeta (`harness.run`). */
export const HarnessRunResult = z.object({ passed: z.boolean(), steps: z.array(GateStep) });
export type HarnessRunResult = z.infer<typeof HarnessRunResult>;

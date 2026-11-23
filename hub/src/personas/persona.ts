import { z } from "zod";
import { EffortLevel } from "../protocol/session-settings.ts";

/** Contenido de `persona.yaml`. */
export const PersonaConfig = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id en kebab-case"),
  name: z.string(),
  role: z.string(),
  /** Runtime que la ejecuta: "claude" (Agent SDK) u "opencode". */
  runtime: z.string().regex(/^[a-z0-9-]+$/).default("claude"),
  model: z.string(),
  /** Solo opencode: agente con el que corre (p. ej. "plan", de solo lectura). */
  agent: z.string().optional(),
  effort: EffortLevel.optional(),
  permissionMode: z.enum(["default", "acceptEdits", "plan", "dontAsk", "auto"]).default("default"),
  tools: z
    .object({ allow: z.array(z.string()).default([]), deny: z.array(z.string()).default([]) })
    .default({ allow: [], deny: [] }),
  maxTurns: z.number().int().positive().default(60),
  color: z.string().optional(),
});
export type PersonaConfig = z.infer<typeof PersonaConfig>;

/** Una persona cargada desde disco: su configuración, su soul y el índice de su memoria. */
export type Persona = PersonaConfig & {
  dir: string;
  memoryDir: string;
  soul: string;
  memoryIndex: string;
};

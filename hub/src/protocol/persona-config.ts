import { z } from "zod";
import { EffortLevel } from "./session-settings.ts";

/** Contenido de `persona.yaml`. */
export const PersonaConfig = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id en kebab-case"),
  name: z.string().min(1),
  role: z.string(),
  /** Runtime que la ejecuta: "claude" (Agent SDK) u "opencode". */
  runtime: z.string().regex(/^[a-z0-9-]+$/).default("claude"),
  model: z.string(),
  /** Solo opencode: agente con el que corre (p. ej. "revisor", de solo lectura). */
  agent: z.string().optional(),
  effort: EffortLevel.optional(),
  permissionMode: z.enum(["default", "acceptEdits", "plan", "dontAsk", "auto"]).default("default"),
  tools: z
    .object({ allow: z.array(z.string()).default([]), deny: z.array(z.string()).default([]) })
    .default({ allow: [], deny: [] }),
  maxTurns: z.number().int().positive().default(60),
  color: z.string().optional(),
  /** Forma de su mascota (flask, circle, cloud…); sin ella, sale de su rol. */
  shape: z.string().optional(),
  /** Paso reflect al cerrar una sesión: propone recuerdos nuevos para aprobar desde la app (SPEC §6.1). */
  reflect: z.boolean().optional(),
});
export type PersonaConfig = z.infer<typeof PersonaConfig>;

/** Tope de MEMORY.md: obliga a la persona a borrar lo menos útil para que quepa lo nuevo. */
export const MEMORY_MAX = 2200;
/** Tope de USER.md, el perfil del usuario que comparten todas las personas. */
export const USER_MAX = 1375;

/** Todo lo que se edita de una persona desde la app: su persona.yaml, su soul.md y su memoria (MEMORY.md). */
export const PersonaProfile = PersonaConfig.extend({
  soul: z.string(),
  /** Tope MEMORY_MAX validado en PersonaRepository.save para devolver `memory_full`. */
  memory: z.string(),
});

/** USER.md: quién es el usuario, sus preferencias y hábitos. Lo leen todas las personas. */
export const UserProfile = z.object({ text: z.string().max(USER_MAX, `USER.md is full: ${USER_MAX} characters max. Summarize or delete what's least useful.`) });
export type PersonaProfile = z.infer<typeof PersonaProfile>;

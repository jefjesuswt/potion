import { z } from "zod";

/** Esfuerzo de razonamiento (Agent SDK `effort`). */
export const EffortLevel = z.enum(["low", "medium", "high", "xhigh", "max"]);
export type EffortLevel = z.infer<typeof EffortLevel>;

/**
 * Modo de permisos (Agent SDK `permissionMode`). La app ofrece tres: auto (un clasificador aprueba lo
 * seguro y pregunta lo dudoso), plan (propone antes de tocar nada) y default, que la app llama "manual".
 */
export const PermissionMode = z.enum(["default", "acceptEdits", "plan", "dontAsk", "auto"]);
export type PermissionMode = z.infer<typeof PermissionMode>;

/** Cómo trabaja una sesión. Se copia de la persona al crearla y se puede cambiar en vivo (`session.configure`). */
export const SessionSettings = z.object({
  model: z.string().min(1),
  /** null: el esfuerzo por defecto del modelo. */
  effort: EffortLevel.nullable(),
  permissionMode: PermissionMode,
});
export type SessionSettings = z.infer<typeof SessionSettings>;

/** Un modelo que se puede elegir, con los niveles de esfuerzo que admite (vacío: no admite esfuerzo). */
export const ModelOption = z.object({
  value: z.string(),
  displayName: z.string(),
  efforts: z.array(EffortLevel),
});
export type ModelOption = z.infer<typeof ModelOption>;

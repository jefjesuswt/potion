import { z } from "zod";

/** Esfuerzo de razonamiento (Agent SDK `effort`). */
/** "none" y "minimal" solo los tienen modelos de opencode (sus variantes); los de Claude van de low a max. */
export const EffortLevel = z.enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"]);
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
  /** Runtime que lo ejecuta; sin él, "claude". La app solo ofrece los del runtime de la persona. */
  runtime: z.string().optional(),
});
export type ModelOption = z.infer<typeof ModelOption>;

/**
 * Un comando de barra del harness de la persona (/compact, un .md de commands, una skill…).
 * `source` dice de dónde sale: integrado, comando del usuario, skill, plugin o comando del proyecto.
 */
export const SlashCommand = z.object({ name: z.string(), description: z.string(), source: z.enum(["builtin", "command", "skill", "plugin", "project"]) });
export type SlashCommand = z.infer<typeof SlashCommand>;

/** Uso de un runtime en una ventana: tokens (entrada + salida) y coste en dólares. */
export const UsageWindow = z.object({ tokens: z.number(), costUsd: z.number() });

/** Lo usado con un runtime que no informa de su cuota (opencode): sin límites, solo consumo. */
export const RuntimeUsage = z.object({ fiveHour: UsageWindow, sevenDay: UsageWindow });
export type RuntimeUsage = z.infer<typeof RuntimeUsage>;

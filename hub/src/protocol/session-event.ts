import { z } from "zod";
import { AttachmentMeta } from "./attachments.ts";
import { MessageFrom, TurnOrigin, TurnSource } from "./turn-origin.ts";

/** Estados de una sesión (máquina de estados en sessions/session-state.ts). */
export const SessionState = z.enum(["queued", "starting", "idle", "running", "waiting_permission", "stopped", "error"]);
export type SessionState = z.infer<typeof SessionState>;

export const Usage = z.object({
  inputTokens: z.number(),
  outputTokens: z.number(),
  cacheReadTokens: z.number(),
  cacheCreationTokens: z.number(),
});
export type Usage = z.infer<typeof Usage>;

/**
 * Eventos normalizados de una sesión. Son independientes del runtime (Claude, opencode…).
 * `text_delta` es efímero: se reenvía en vivo pero no se guarda en el log.
 */
export const SessionEvent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user_message"), text: z.string(), mode: z.enum(["steer", "queue", "interrupt"]), origin: TurnOrigin.optional(), source: TurnSource.optional(), attachments: z.array(AttachmentMeta).optional(), from: MessageFrom.optional(), command: z.string().optional(), /** Llegó con el agente en un turno: espera a entrar (la web lo marca «Queued»). */ duringTurn: z.boolean().optional() }),
  z.object({ kind: z.literal("text_delta"), messageId: z.string(), delta: z.string() }),
  z.object({ kind: z.literal("text"), messageId: z.string(), text: z.string() }),
  z.object({ kind: z.literal("tool_use"), toolUseId: z.string(), name: z.string(), summary: z.string(), input: z.unknown() }),
  z.object({
    kind: z.literal("tool_result"),
    toolUseId: z.string(),
    isError: z.boolean(),
    /** Una línea, para la fila plegada del chat. */
    summary: z.string(),
    /** La salida con sus saltos de línea (recortada si es muy larga), para la terminal. Falta en eventos antiguos. */
    output: z.string().optional(),
  }),
  z.object({
    kind: z.literal("turn_end"),
    outcome: z.enum(["success", "error", "interrupted"]),
    numTurns: z.number(),
    costUsd: z.number(),
    usage: Usage,
  }),
  z.object({ kind: z.literal("runtime_error"), message: z.string() }),
]);
export type SessionEvent = z.infer<typeof SessionEvent>;

export const EPHEMERAL_KINDS: ReadonlySet<SessionEvent["kind"]> = new Set(["text_delta"]);

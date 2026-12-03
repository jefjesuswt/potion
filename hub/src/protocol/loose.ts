import { z } from "zod";
import { SessionSummary } from "./hub-messages.ts";

/** Runtimes que soportan sesiones sueltas (sin persona). */
export const LooseRuntime = z.enum(["claude", "opencode", "agy"]);
export type LooseRuntime = z.infer<typeof LooseRuntime>;

/** Una conversación existente en un runtime local, descubierta en solo lectura. */
export const LooseSession = z.object({
  runtime: LooseRuntime,
  id: z.string().min(1),
  /** Título, primer mensaje o vista previa de la conversación. */
  title: z.string(),
  projectDir: z.string(),
  gitBranch: z.string().optional(),
  updatedAt: z.number(),
  createdAt: z.number().optional(),
  /** Claude y opencode pueden copiar (fork); agy solo continúa en el sitio. */
  canFork: z.boolean(),
  /** true cuando el runtime indica que la conversación sigue activa (agy: not_fully_idle). */
  inUse: z.boolean().optional(),
  /** Nodo al que pertenece la sesión; ausente = máquina del principal. */
  nodeId: z.string().optional(),
});
export type LooseSession = z.infer<typeof LooseSession>;

export const LooseMessageRole = z.enum(["user", "assistant", "system"]);
export type LooseMessageRole = z.infer<typeof LooseMessageRole>;

/** Mensaje simplificado del historial de una sesión suelta (para leer sin continuar). */
export const LooseHistoryMessage = z.object({
  role: LooseMessageRole,
  text: z.string(),
  at: z.number().optional(),
});
export type LooseHistoryMessage = z.infer<typeof LooseHistoryMessage>;

export const LooseHistory = z.object({
  messages: z.array(LooseHistoryMessage),
  /** true cuando el runtime solo puede devolver una vista previa (agy), no el historial completo. */
  partial: z.boolean().optional(),
});
export type LooseHistory = z.infer<typeof LooseHistory>;

/** Un runtime con sesiones sueltas instalado en el hub, y dónde mira para encontrarlas (estado vacío). */
export const LooseRuntimeInfo = z.object({
  runtime: LooseRuntime,
  /** «Claude Code», «opencode», «Antigravity». */
  name: z.string(),
  canFork: z.boolean(),
  /** Carpetas o archivos que se miran al listar. */
  searched: z.array(z.string()),
  /** Nodo donde está instalado este runtime; ausente = máquina del principal. */
  nodeId: z.string().optional(),
});
export type LooseRuntimeInfo = z.infer<typeof LooseRuntimeInfo>;

export const LooseContinueMode = z.enum(["fork", "here"]);
export type LooseContinueMode = z.infer<typeof LooseContinueMode>;

/** Peticiones del cliente para sesiones sueltas (docs/decisions/0046). */
export const LooseMessages = {
  /** Runtimes instalados (para filtros, «New session» y el estado vacío). */
  "loose.runtimes": z.object({ nodeId: z.string().min(1).optional() }),
  "loose.list": z.object({
    runtime: LooseRuntime.optional(),
    limit: z.number().int().positive().max(500).optional(),
    nodeId: z.string().min(1).optional(),
  }),
  "loose.history": z.object({
    runtime: LooseRuntime,
    id: z.string().min(1),
    limit: z.number().int().positive().max(1000).optional(),
    offset: z.number().int().nonnegative().optional(),
    nodeId: z.string().min(1).optional(),
  }),
  "loose.continue": z.object({
    runtime: LooseRuntime,
    id: z.string().min(1),
    mode: LooseContinueMode,
    text: z.string().optional(),
    nodeId: z.string().min(1).optional(),
  }),
} as const;

export const LooseResponses = {
  "loose.runtimes": z.array(LooseRuntimeInfo),
  "loose.list": z.array(LooseSession),
  "loose.history": LooseHistory,
  "loose.continue": SessionSummary,
} as const;

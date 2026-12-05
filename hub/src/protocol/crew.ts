import { z } from "zod";

/** Plan y subagentes de una sesión (docs/features/plan-y-subagentes.md, decisión 0049). */
export const CrewPhase = z.enum(["plan", "design", "delegate", "review", "close"]);
export type CrewPhase = z.infer<typeof CrewPhase>;

export const CrewTask = z.object({ title: z.string(), after: z.array(z.number().int()).default([]) });
export type CrewTask = z.infer<typeof CrewTask>;

/** Lo que informa el agente principal con la herramienta `progress`. */
export const CrewPlan = z.object({
  title: z.string(),
  phase: CrewPhase,
  total: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  finished: z.boolean(),
  tasks: z.array(CrewTask),
  updatedAt: z.number(),
});
export type CrewPlan = z.infer<typeof CrewPlan>;

export const CrewAgentStatus = z.enum(["running", "done", "failed", "stopped"]);
export type CrewAgentStatus = z.infer<typeof CrewAgentStatus>;

/** Un subagente (herramienta `Agent` del SDK). Los `step*` los informa él mismo con la herramienta `step`. */
export const CrewAgent = z.object({
  id: z.string(),
  toolUseId: z.string().optional(),
  type: z.string(),
  description: z.string(),
  status: CrewAgentStatus,
  model: z.string().optional(),
  /** 1 si lo lanzó el agente principal; N+1 si lo lanzó un subagente de profundidad N. */
  depth: z.number().int().positive(),
  /** Contexto de su última petición al modelo (entrada + caché). */
  contextTokens: z.number().int().nonnegative(),
  tokens: z.number().int().nonnegative(),
  toolUses: z.number().int().nonnegative(),
  durationMs: z.number().int().nonnegative(),
  lastTool: z.string().optional(),
  summary: z.string().optional(),
  stepDone: z.number().int().nonnegative().optional(),
  stepTotal: z.number().int().positive().optional(),
  stepNote: z.string().optional(),
  startedAt: z.number(),
  endedAt: z.number().optional(),
});
export type CrewAgent = z.infer<typeof CrewAgent>;

export const SessionCrew = z.object({ sessionId: z.string(), plan: CrewPlan.nullable(), agents: z.array(CrewAgent) });
export type SessionCrew = z.infer<typeof SessionCrew>;

export const CrewMessages = {
  /** El plan y los subagentes de la sesión (en memoria: tras reiniciar el hub, vacío hasta que vuelva a haber). */
  "session.crew": z.object({ sessionId: z.string() }),
} as const;

export const CrewResponses = {
  "session.crew": SessionCrew,
} as const;

export const CrewEvents = {
  /** Cambió el plan o algún subagente de la sesión. Lleva la lista entera. */
  "session.crew": SessionCrew,
} as const;

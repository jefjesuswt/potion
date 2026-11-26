import { z } from "zod";

/**
 * Revisión de planes (docs/decisions/0040): cada `ExitPlanMode` de una sesión en modo plan
 * es una versión de su plan, que se comenta, se edita y se aprueba o se devuelve con cambios.
 */
export const PlanStatus = z.enum(["pending", "changes_requested", "approved", "expired"]);
export type PlanStatus = z.infer<typeof PlanStatus>;

export const PlanAuthor = z.enum(["agent", "user"]);

/** Una versión sin su texto (el texto se pide con `plan.version`). */
export const PlanVersionMeta = z.object({
  version: z.number().int().min(1),
  author: PlanAuthor,
  createdAt: z.number(),
  /** Copia en disco, relativa al proyecto (`.potion/plans/<sesión>-vN.md`); null si no se pudo escribir. */
  path: z.string().nullable(),
});
export type PlanVersionMeta = z.infer<typeof PlanVersionMeta>;

export const PlanVersion = PlanVersionMeta.extend({ planId: z.string(), text: z.string() });
export type PlanVersion = z.infer<typeof PlanVersion>;

/** Comentario sobre un bloque de markdown de primer nivel de una versión. */
export const PlanComment = z.object({
  id: z.string(),
  version: z.number().int().min(1),
  /** Índice del bloque en esa versión (párrafo, lista, encabezado, código…). */
  block: z.number().int().nonnegative(),
  /** Texto del bloque comentado, para citarlo aunque cambie la versión. */
  quote: z.string().max(4000),
  text: z.string().min(1).max(4000),
  createdAt: z.number(),
  /** Ya se le mandó al agente con "Pedir cambios". */
  sent: z.boolean(),
});
export type PlanComment = z.infer<typeof PlanComment>;

export const PlanReview = z.object({
  id: z.string(),
  sessionId: z.string(),
  personaId: z.string(),
  projectDir: z.string(),
  title: z.string(),
  status: PlanStatus,
  /** El agente está esperando la respuesta (se puede aprobar o pedir cambios). */
  awaiting: z.boolean(),
  versions: z.array(PlanVersionMeta).min(1),
  comments: z.array(PlanComment),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type PlanReview = z.infer<typeof PlanReview>;

const PlanRef = z.object({ planId: z.string().min(1) });

export const PlanMessages = {
  "plans.list": z.object({ sessionId: z.string().optional() }),
  "plan.version": PlanRef.extend({ version: z.number().int().min(1) }),
  "plan.comment": PlanRef.extend({
    version: z.number().int().min(1),
    block: z.number().int().nonnegative(),
    quote: z.string().max(4000),
    text: z.string().trim().min(1).max(4000),
  }),
  "plan.comment.delete": PlanRef.extend({ commentId: z.string().min(1) }),
  /** Tu versión del plan: pasa a ser la última (autor "user"). */
  "plan.edit": PlanRef.extend({ text: z.string().trim().min(1) }),
  /** El agente sale de plan mode con la última versión. */
  "plan.approve": PlanRef,
  /** El agente recibe los comentarios sin enviar (cita + comentario) y `message`, y revisa el plan. */
  "plan.requestChanges": PlanRef.extend({ message: z.string().optional() }),
} as const;

export const PlanResponses = {
  "plans.list": z.array(PlanReview),
  "plan.version": PlanVersion,
  "plan.comment": PlanReview,
  "plan.comment.delete": PlanReview,
  "plan.edit": PlanReview,
  "plan.approve": PlanReview,
  "plan.requestChanges": PlanReview,
} as const;

import { z } from "zod";

/** Columnas del kanban (SPEC §11). */
export const CardStatus = z.enum(["backlog", "ready", "in_progress", "review", "verified", "done", "blocked"]);
export type CardStatus = z.infer<typeof CardStatus>;

/** Quién actúa sobre el tablero: tú desde la app, o una sesión de agente (fase 3, vía MCP). */
export const Actor = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("human") }),
  z.object({ kind: z.literal("session"), sessionId: z.string(), personaId: z.string() }),
]);
export type Actor = z.infer<typeof Actor>;

export const EvidenceKind = z.enum(["test", "screenshot", "video", "log", "trace", "other"]);

export const Evidence = z.object({
  id: z.string(),
  path: z.string(),
  kind: EvidenceKind,
  addedBy: Actor,
  addedAt: z.number(),
});
export type Evidence = z.infer<typeof Evidence>;

export const VerdictValue = z.enum(["PASS", "FAIL", "BLOCKED"]);

export const Verdict = z.object({
  id: z.string(),
  verdict: VerdictValue,
  reason: z.string(),
  /** Ids de evidencia de la tarjeta en los que se apoya el veredicto. */
  evidenceIds: z.array(z.string()),
  by: Actor,
  createdAt: z.number(),
});
export type Verdict = z.infer<typeof Verdict>;

export const CardComment = z.object({ id: z.string(), text: z.string(), by: Actor, createdAt: z.number() });

export const Card = z.object({
  id: z.string(),
  projectDir: z.string(),
  title: z.string(),
  body: z.string(),
  feature: z.string().optional(),
  status: CardStatus,
  /** Sesión que hizo el trabajo. Nunca puede dar el PASS que lleva la tarjeta a "verified". */
  ownerSessionId: z.string().optional(),
  assignees: z.array(z.string()),
  blockedReason: z.string().optional(),
  evidence: z.array(Evidence),
  verdicts: z.array(Verdict),
  comments: z.array(CardComment),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Card = z.infer<typeof Card>;

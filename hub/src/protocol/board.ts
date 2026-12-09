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
  /** Quién llevaba la tarjeta cuando se dio: la racha de FAILs se cuenta por owner (97b2ddb4). */
  ownerSessionId: z.string().optional(),
  createdAt: z.number(),
  /** Huella del trabajo (la de los gates, 0024) al dar el veredicto: sin cambios desde un FAIL no se vuelve a review. */
  fingerprint: z.string().optional(),
});
export type Verdict = z.infer<typeof Verdict>;

/** Un comando de verificación del harness en una pasada (0024). `output` es el final de su salida si falló. */
export const GateStep = z.object({
  name: z.string(),
  status: z.enum(["pending", "running", "passed", "failed"]),
  durationMs: z.number().optional(),
  output: z.string().optional(),
});
export type GateStep = z.infer<typeof GateStep>;

/** Cuándo corre un gate: al acabar cada turno del worker (rápidos) o al pedir review (todos). */
export const GateStage = z.enum(["turn", "review"]);
export type GateStage = z.infer<typeof GateStage>;

/**
 * La última pasada de gates de una tarjeta. `fingerprint` es el estado de la carpeta contra el que pasó.
 * `stage` ausente = "review" (las pasadas de antes de que hubiera etapas).
 */
export const GateRun = z.object({
  status: z.enum(["running", "passed", "failed"]),
  stage: GateStage.optional(),
  /** Volver a correr un solo gate (desde la UI): no cuenta para review, que exige la pasada completa. */
  only: z.string().optional(),
  steps: z.array(GateStep),
  fingerprint: z.string().optional(),
  /** Commit (HEAD) de la carpeta sobre el que corrieron los gates: el revisor lo compara con el PR. */
  head: z.string().optional(),
  /** Había cambios sin confirmar al correr: el HEAD coincide con el PR pero se probó más código. */
  dirty: z.boolean().optional(),
  startedAt: z.number(),
  finishedAt: z.number().optional(),
});
export type GateRun = z.infer<typeof GateRun>;

/** Un intento de la arena: una persona hace la tarjeta en su propio worktree (rama `potion/<id>`). */
export const ArenaAttempt = z.object({
  id: z.string(),
  personaId: z.string(),
  sessionId: z.string(),
  dir: z.string(),
  branch: z.string(),
  /** working: su sesión sigue; done: acabó su turno y pasó por los gates. */
  status: z.enum(["working", "done"]),
  gateRun: GateRun.optional(),
  /** Líneas añadidas y quitadas frente a HEAD. */
  added: z.number().int().optional(),
  removed: z.number().int().optional(),
  score: z.number().optional(),
  reason: z.string().optional(),
});
export type ArenaAttempt = z.infer<typeof ArenaAttempt>;

/**
 * Arena best-of-N (0031): 2 o 3 intentos de la misma tarjeta en paralelo; un juez los puntúa a ciegas y tú
 * eliges cuál se queda (promote). Las ramas perdedoras se borran.
 */
export const Arena = z.object({
  status: z.enum(["running", "judging", "decided", "promoted", "discarded"]),
  judgePersonaId: z.string(),
  attempts: z.array(ArenaAttempt),
  /** El intento que el juez prefiere (ausente si empate o sin juicio). */
  winnerId: z.string().optional(),
  /** Por qué no hubo juicio (el juez falló), si pasó. */
  error: z.string().optional(),
  promotedId: z.string().optional(),
});
export type Arena = z.infer<typeof Arena>;

export const CardComment = z.object({ id: z.string(), text: z.string(), by: Actor, createdAt: z.number() });

export const Card = z.object({
  id: z.string(),
  projectDir: z.string(),
  /** Proyecto de la tarjeta (el repo principal si se creó en un worktree). Ausente en tarjetas antiguas: usa `projectDir`. */
  environment: z.string().optional(),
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
  /** Gates del harness (.potion/harness.json) en la última petición de review. */
  gateRun: GateRun.optional(),
  /** Pasadas de gates seguidas que han fallado; vuelve a 0 cuando una pasa. Ausente = 0. */
  gateFailures: z.number().int().nonnegative().optional(),
  /** Las últimas pasadas terminadas (hasta 10, la más reciente al final), para ver qué cambió entre una y otra. */
  gateHistory: z.array(GateRun).optional(),
  arena: Arena.optional(),
  /**
   * Instante en que se archivó (ms). Ausente = en el tablero. Se archivan tarjetas en done
   * (terminadas), blocked o backlog (descartadas); desarchivar la devuelve a su estado anterior.
   * El tablero (`board.get`) no lista archivadas.
   */
  archivedAt: z.number().int().nonnegative().optional(),
  /** Estado en que estaba al archivarla (para devolverla con `unarchive`). Ausente = done (antiguas). */
  archivedFrom: CardStatus.optional(),
  /** Motivo del descarte (solo al archivar blocked o backlog a mano). */
  archiveReason: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Card = z.infer<typeof Card>;

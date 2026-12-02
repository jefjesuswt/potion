import { z } from "zod";

/** Tope de turnos que se puede pedir a un debate (cada intervención o pase cuenta uno). */
export const DEBATE_MAX_TURNS = 100;

/** Identificador de una intervención humana (steer) en `Debate.turns`. Nunca colisiona con persona.id ([a-z0-9-]+). */
export const DEBATE_HUMAN_ID = "__human__";

const NonEmpty = z.string().trim().min(1);

/** Objetivo de un debate (docs/decisions/0047): guía la conversación y define el formato del resultado. */
export const ChooseGoal = z.object({
  kind: z.literal("choose"),
  question: NonEmpty,
  options: z.array(NonEmpty).min(2).max(5),
});
export const DecisionGoal = z.object({ kind: z.literal("decision"), question: NonEmpty });
export const CardsGoal = z.object({ kind: z.literal("cards"), question: NonEmpty });
export const RisksGoal = z.object({ kind: z.literal("risks"), question: NonEmpty });
export const FreeGoal = z.object({ kind: z.literal("free") });

/** Objetivos aceptados al abrir un debate (`debate.start`). Nunca incluye `free`. */
export const DebateGoal = z.discriminatedUnion("kind", [ChooseGoal, DecisionGoal, CardsGoal, RisksGoal]);
export type DebateGoal = z.infer<typeof DebateGoal>;

/** Objetivo guardado en un debate: incluye `free` solo para leer debates anteriores a 0047. */
export const StoredDebateGoal = z.discriminatedUnion("kind", [ChooseGoal, DecisionGoal, CardsGoal, RisksGoal, FreeGoal]);
export type StoredDebateGoal = z.infer<typeof StoredDebateGoal>;

/** Borrador del resultado según el tipo de objetivo. */
export const ChooseDraft = z.object({
  winner: z.number().int().nonnegative(),
  reasons: z.array(NonEmpty).min(1),
  rejected: z.array(z.object({ option: NonEmpty, why: NonEmpty })),
});
export type ChooseDraft = z.infer<typeof ChooseDraft>;

export const DecisionDraft = z.object({
  title: NonEmpty,
  context: NonEmpty,
  decision: NonEmpty,
  consequences: z.array(NonEmpty),
});
export type DecisionDraft = z.infer<typeof DecisionDraft>;

export const CardsDraft = z.object({
  cards: z.array(z.object({ title: NonEmpty, body: NonEmpty })).min(1).max(8),
});
export type CardsDraft = z.infer<typeof CardsDraft>;

export const RiskSeverity = z.enum(["low", "medium", "high"]);
export type RiskSeverity = z.infer<typeof RiskSeverity>;

export const RisksDraft = z.object({
  items: z.array(z.object({ risk: NonEmpty, severity: RiskSeverity, mitigation: NonEmpty })).min(1),
  openQuestions: z.array(NonEmpty),
});
export type RisksDraft = z.infer<typeof RisksDraft>;

export const DebateOutcomeDraft = z.union([ChooseDraft, DecisionDraft, CardsDraft, RisksDraft]);
export type DebateOutcomeDraft = z.infer<typeof DebateOutcomeDraft>;

/** Qué dejó el resultado al aprobarse: ruta de decisión, ids de tarjetas en Backlog o guardado en el debate. */
export const DebateOutcomeApplied = z.union([
  z.object({ path: NonEmpty }),
  z.object({ cardIds: z.array(NonEmpty) }),
  z.object({ saved: z.literal(true) }),
]);
export type DebateOutcomeApplied = z.infer<typeof DebateOutcomeApplied>;

export const DebateOutcomeStatus = z.enum(["drafting", "proposed", "approved", "discarded", "failed"]);
export type DebateOutcomeStatus = z.infer<typeof DebateOutcomeStatus>;

/** Estado del resultado redactado por el moderador al cerrar un debate (docs/decisions/0047). */
export const DebateOutcome = z.object({
  status: DebateOutcomeStatus,
  draft: DebateOutcomeDraft.optional(),
  raw: z.string().optional(),
  error: z.string().optional(),
  applied: DebateOutcomeApplied.optional(),
  moderatorId: z.string(),
  updatedAt: z.number(),
});
export type DebateOutcome = z.infer<typeof DebateOutcome>;

/** Un turno: lo que dijo una persona, que pasó, o una intervención del usuario (personaId = DEBATE_HUMAN_ID). */
export const DebateTurn = z.object({
  personaId: z.string(),
  round: z.number().int().nonnegative(),
  text: z.string(),
  passed: z.boolean(),
  at: z.number(),
});
export type DebateTurn = z.infer<typeof DebateTurn>;

/**
 * Por qué se cerró: others_passed = todos pasaron menos quien abrió la ronda (la regla que manda);
 * all_passed = pasaron todos; coordinator = el coordinador dio el debate por cerrado; max_turns = se
 * agotaron los turnos; user = lo cerraste tú; error = una sesión no pudo seguir; interrupted = el hub
 * se reinició mientras estaba en marcha (puedes reabrirlo escribiendo).
 */
export const DebateEnd = z.enum(["others_passed", "all_passed", "coordinator", "max_turns", "user", "error", "interrupted"]);
export type DebateEnd = z.infer<typeof DebateEnd>;

/**
 * Un debate en grupo (docs/decisions/0021 y 0047): las personas hablan por rondas, una cada vez,
 * hacia un objetivo concreto; al cerrar, el moderador redacta el resultado para aprobar o descartar.
 */
export const Debate = z.object({
  id: z.string(),
  topic: z.string(),
  goal: StoredDebateGoal,
  personaIds: z.array(z.string()).min(2),
  /** Persona encargada de redactar el resultado al cerrar (coordinador, elegida o la primera). */
  moderatorId: z.string().optional(),
  maxTurns: z.number().int().positive(),
  /** La sesión de cada persona (su lado del debate), por id de persona. */
  sessionIds: z.record(z.string(), z.string()),
  turns: z.array(DebateTurn),
  round: z.number().int().nonnegative(),
  /** A quién le toca; null si está cerrado. */
  speaking: z.string().nullable(),
  status: z.enum(["running", "closed"]),
  endedBy: DebateEnd.nullable(),
  outcome: DebateOutcome.optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Debate = z.infer<typeof Debate>;

export const DebateMessages = {
  "debates.list": z.object({}),
  /** Abre un debate en grupo con objetivo obligatorio (docs/decisions/0021 y 0047). */
  "debate.start": z.object({
    topic: z.string().min(1),
    personaIds: z.array(z.string()).min(2),
    /** Turnos entre todos (cada intervención o pase cuenta uno). */
    maxTurns: z.number().int().min(1).max(DEBATE_MAX_TURNS).default(20),
    /** Carpeta de las sesiones; obligatoria con `decision` y `cards`. Sin ella, `~/.potion/chats`. */
    projectDir: z.string().optional(),
    goal: DebateGoal,
    /** Quien redacta el resultado si no hay coordinador (por defecto, la primera persona). */
    moderatorId: z.string().min(1).optional(),
  }),
  /** Lo cierras tú: nadie más habla. Con `withOutcome` (por defecto true), pide el resultado al moderador. */
  "debate.close": z.object({
    debateId: z.string(),
    withOutcome: z.boolean().default(true),
  }),
  /** Intervención humana en un debate: si está en marcha, todos la reciben en su siguiente turno; si estaba cerrado, lo reabre. */
  "debate.steer": z.object({
    debateId: z.string(),
    text: z.string().min(1),
    /** Turnos extra al reabrir si se habían agotado. */
    extraTurns: z.number().int().min(1).max(DEBATE_MAX_TURNS).optional(),
  }),
  /** Edita el borrador del resultado mientras está en `proposed`. */
  "debate.outcome.update": z.object({
    debateId: z.string().min(1),
    draft: DebateOutcomeDraft,
  }),
  /** Aprueba (y aplica) o descarta el resultado propuesto. */
  "debate.outcome.resolve": z.object({
    debateId: z.string().min(1),
    decision: z.enum(["approve", "discard"]),
  }),
  /** Pide otra redacción al moderador desde `discarded` o `failed`. */
  "debate.outcome.redraft": z.object({
    debateId: z.string().min(1),
  }),
} as const;

export const DebateResponses = {
  "debates.list": z.array(Debate),
  "debate.start": Debate,
  "debate.close": Debate,
  "debate.steer": Debate,
  "debate.outcome.update": Debate,
  "debate.outcome.resolve": Debate,
  "debate.outcome.redraft": Debate,
} as const;

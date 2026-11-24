import { z } from "zod";

/** Tope de turnos que se puede pedir a un debate (cada intervención o pase cuenta uno). */
export const DEBATE_MAX_TURNS = 100;

/** Identificador de una intervención humana (steer) en `Debate.turns`. Nunca colisiona con persona.id ([a-z0-9-]+). */
export const DEBATE_HUMAN_ID = "__human__";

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
 * Un debate en grupo (docs/decisions/0021): las personas hablan por rondas, una cada vez, y cada una puede
 * pasar. La ronda r la abre `personaIds[r % n]`.
 */
export const Debate = z.object({
  id: z.string(),
  topic: z.string(),
  personaIds: z.array(z.string()).min(2),
  maxTurns: z.number().int().positive(),
  /** La sesión de cada persona (su lado del debate), por id de persona. */
  sessionIds: z.record(z.string(), z.string()),
  turns: z.array(DebateTurn),
  round: z.number().int().nonnegative(),
  /** A quién le toca; null si está cerrado. */
  speaking: z.string().nullable(),
  status: z.enum(["running", "closed"]),
  endedBy: DebateEnd.nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Debate = z.infer<typeof Debate>;

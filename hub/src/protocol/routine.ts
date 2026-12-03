import { z } from "zod";

/** Cuándo se dispara una rutina programada (docs/decisions/0036). */
export const RoutineSchedule = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("daily"), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) }),
  z.object({
    kind: z.literal("weekly"),
    dayOfWeek: z.number().int().min(0).max(6),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
  }),
  z.object({ kind: z.literal("interval"), everyMinutes: z.number().int().min(1).max(10080) }),
  /** Expresión cron de 5 campos (minuto hora día-del-mes mes día-de-la-semana), p. ej. `0 9 * * 1-5`. */
  z.object({ kind: z.literal("cron"), expr: z.string().trim().min(9).max(120) }),
  /** Una sola vez, en ese instante (epoch ms). Tras correr queda sin próxima ejecución. */
  z.object({ kind: z.literal("once"), at: z.number().int().positive() }),
]);
export type RoutineSchedule = z.infer<typeof RoutineSchedule>;

/** `missed`: le tocaba mientras el hub estaba apagado y la rutina dice «skip». */
export const RoutineRunStatus = z.enum(["running", "success", "error", "interrupted", "missed"]);
export type RoutineRunStatus = z.infer<typeof RoutineRunStatus>;

export const RoutineTrigger = z.enum(["schedule", "manual"]);
export type RoutineTrigger = z.infer<typeof RoutineTrigger>;

export const RoutineRun = z.object({
  id: z.string(),
  routineId: z.string(),
  sessionId: z.string().nullable(),
  trigger: RoutineTrigger,
  status: RoutineRunStatus,
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  summary: z.string().nullable(),
  error: z.string().nullable(),
});
export type RoutineRun = z.infer<typeof RoutineRun>;

/**
 * Qué puede hacer una corrida sin nadie delante (docs/features/rutinas.md). Leer y buscar, siempre.
 * Lo demás que pida permiso se rechaza solo, salvo lo que esté aquí.
 */
export const RoutineAccess = z.object({
  /** Editar y crear archivos (Edit, Write…). */
  edits: z.boolean().default(false),
  /** Buscar y leer en la web (WebSearch, WebFetch). */
  web: z.boolean().default(false),
  /** Comandos que puede ejecutar: la orden exacta o seguida de argumentos, sin `;`, `&&`, `|`, `$()` ni redirecciones. */
  commands: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
});
export type RoutineAccess = z.infer<typeof RoutineAccess>;

/** Si le tocó mientras el hub estaba apagado: correr una vez al volver, o saltarla y anotarla como `missed`. */
export const RoutineMissedRuns = z.enum(["run_once", "skip"]);
/** Cuándo avisar al terminar una corrida. */
export const RoutineNotify = z.enum(["always", "on_failure", "never"]);

const DEFAULT_ACCESS: RoutineAccess = { edits: false, web: false, commands: [] };

export const Routine = z.object({
  id: z.string(),
  name: z.string(),
  personaId: z.string(),
  projectDir: z.string().nullable(),
  prompt: z.string(),
  schedule: RoutineSchedule,
  enabled: z.boolean(),
  lastRunAt: z.number().nullable(),
  nextRunAt: z.number().nullable(),
  lastStatus: RoutineRunStatus.nullable(),
  /** Zona IANA (`America/Caracas`); null = la del equipo del hub. */
  timezone: z.string().nullable().default(null),
  access: RoutineAccess.default(DEFAULT_ACCESS),
  missedRuns: RoutineMissedRuns.default("run_once"),
  notify: RoutineNotify.default("on_failure"),
  /** Estados de las últimas corridas, la más reciente primero (máx. 10). Lo calcula el hub. */
  recent: z.array(RoutineRunStatus).default([]),
  /** Corridas con error seguidas, desde la última buena. */
  failureStreak: z.number().int().nonnegative().default(0),
  /** Resumen y duración de la última corrida terminada. */
  lastSummary: z.string().nullable().default(null),
  lastDurationMs: z.number().int().nonnegative().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Routine = z.infer<typeof Routine>;

export const RoutineDraft = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1).max(120),
  personaId: z.string().min(1),
  projectDir: z.string().nullable().optional(),
  prompt: z.string().min(1).max(8000),
  schedule: RoutineSchedule,
  enabled: z.boolean().default(true),
  timezone: z.string().trim().min(1).max(64).nullable().optional(),
  access: RoutineAccess.optional(),
  missedRuns: RoutineMissedRuns.optional(),
  notify: RoutineNotify.optional(),
});
export type RoutineDraft = z.infer<typeof RoutineDraft>;

export const RoutineMessages = {
  "routines.list": z.object({ personaId: z.string().optional() }),
  "routine.save": z.object({ routine: RoutineDraft }),
  "routine.delete": z.object({ routineId: z.string().min(1) }),
  "routine.run": z.object({ routineId: z.string().min(1) }),
  "routine.runs": z.object({ routineId: z.string().min(1), limit: z.number().int().min(1).max(100).default(20) }),
} as const;

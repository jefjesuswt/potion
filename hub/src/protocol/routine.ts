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
]);
export type RoutineSchedule = z.infer<typeof RoutineSchedule>;

export const RoutineRunStatus = z.enum(["running", "success", "error", "interrupted"]);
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
});
export type RoutineDraft = z.infer<typeof RoutineDraft>;

export const RoutineMessages = {
  "routines.list": z.object({ personaId: z.string().optional() }),
  "routine.save": z.object({ routine: RoutineDraft }),
  "routine.delete": z.object({ routineId: z.string().min(1) }),
  "routine.run": z.object({ routineId: z.string().min(1) }),
  "routine.runs": z.object({ routineId: z.string().min(1), limit: z.number().int().min(1).max(100).default(20) }),
} as const;

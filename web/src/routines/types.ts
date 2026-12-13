// Rutinas programadas: tipos locales que reflejan hub/src/protocol/routine.ts
// (la web no importa el hub). Contrato: docs/features/rutinas.md.

export type RoutineSchedule =
  | { kind: "daily"; hour: number; minute: number }
  | { kind: "weekly"; dayOfWeek: number; hour: number; minute: number }
  | { kind: "interval"; everyMinutes: number }
  | { kind: "cron"; expr: string }
  | { kind: "once"; at: number };

export type RoutineRunStatus = "running" | "success" | "error" | "interrupted" | "missed";
export type RoutineTrigger = "schedule" | "manual";
export type RoutineMissedRuns = "run_once" | "skip";
export type RoutineNotify = "always" | "on_failure" | "never";

export interface RoutineAccess {
  edits: boolean;
  web: boolean;
  commands: string[];
}

export interface Routine {
  id: string;
  name: string;
  personaId: string;
  projectDir: string | null;
  prompt: string;
  schedule: RoutineSchedule;
  enabled: boolean;
  lastRunAt: number | null;
  nextRunAt: number | null;
  lastStatus: RoutineRunStatus | null;
  timezone: string | null;
  access: RoutineAccess;
  missedRuns: RoutineMissedRuns;
  notify: RoutineNotify;
  recent: RoutineRunStatus[];
  failureStreak: number;
  lastSummary: string | null;
  lastDurationMs: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface RoutineRun {
  id: string;
  routineId: string;
  sessionId: string | null;
  trigger: RoutineTrigger;
  status: RoutineRunStatus;
  startedAt: number;
  endedAt: number | null;
  summary: string | null;
  error: string | null;
}

/** Lo que se manda en `routine.save` (RoutineDraft del hub). */
export interface RoutineDraft {
  id?: string;
  name: string;
  personaId: string;
  projectDir: string | null;
  prompt: string;
  schedule: RoutineSchedule;
  enabled: boolean;
  timezone: string | null;
  access: RoutineAccess;
  missedRuns: RoutineMissedRuns;
  notify: RoutineNotify;
}

export function draftFromRoutine(r: Routine): RoutineDraft {
  return {
    id: r.id,
    name: r.name,
    personaId: r.personaId,
    projectDir: r.projectDir,
    prompt: r.prompt,
    schedule: r.schedule,
    enabled: r.enabled,
    timezone: r.timezone,
    access: r.access,
    missedRuns: r.missedRuns,
    notify: r.notify,
  };
}

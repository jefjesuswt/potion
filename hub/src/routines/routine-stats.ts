import type { Routine, RoutineRun } from "../protocol/index.ts";

export const RECENT_RUNS = 10;

/**
 * Lo que la tarjeta muestra de las últimas corridas (más reciente primero): sus estados, cuántos errores seguidos
 * lleva y el resumen y la duración de la última terminada. Se calcula al leer; no se guarda.
 */
export function withStats(routine: Routine, runs: RoutineRun[]): Routine {
  const recent = runs.slice(0, RECENT_RUNS);
  const finished = recent.filter((r) => r.status !== "running" && r.status !== "missed");
  let failureStreak = 0;
  for (const r of finished) {
    if (r.status !== "error") break;
    failureStreak += 1;
  }
  const last = finished[0];
  return {
    ...routine,
    recent: recent.map((r) => r.status),
    failureStreak,
    lastSummary: last ? (last.summary ?? last.error ?? null) : null,
    lastDurationMs: last?.endedAt != null ? Math.max(0, last.endedAt - last.startedAt) : null,
  };
}

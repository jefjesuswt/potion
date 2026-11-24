import type { RoutineSchedule } from "../protocol/index.ts";

const DAY_MS = 86_400_000;

/**
 * Calcula la próxima ejecución (epoch ms) estrictamente posterior a `afterMs`,
 * usando la hora local del equipo donde corre el hub para `daily` y `weekly`.
 */
export function computeNextRun(schedule: RoutineSchedule, afterMs: number): number {
  if (schedule.kind === "interval") {
    return afterMs + schedule.everyMinutes * 60_000;
  }
  const d = new Date(afterMs);
  d.setHours(schedule.hour, schedule.minute, 0, 0);
  if (schedule.kind === "daily") {
    if (d.getTime() <= afterMs) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  const diffDays = (schedule.dayOfWeek - d.getDay() + 7) % 7;
  if (diffDays > 0) d.setDate(d.getDate() + diffDays);
  if (d.getTime() <= afterMs) d.setDate(d.getDate() + 7);
  return d.getTime();
}

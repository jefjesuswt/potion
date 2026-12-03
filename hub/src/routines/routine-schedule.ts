import { Cron } from "croner";
import type { RoutineSchedule } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";

/** Patrón cron de 5 campos equivalente, o null si el horario no es de calendario (intervalo, una vez). */
export function cronPattern(schedule: RoutineSchedule): string | null {
  switch (schedule.kind) {
    case "daily":
      return `${schedule.minute} ${schedule.hour} * * *`;
    case "weekly":
      return `${schedule.minute} ${schedule.hour} * * ${schedule.dayOfWeek}`;
    case "cron":
      return schedule.expr;
    default:
      return null;
  }
}

/**
 * Próxima ejecución (epoch ms) estrictamente posterior a `afterMs`, o null si ya no habrá más (una vez, pasada).
 * Los horarios de calendario usan `timezone` (IANA) o, sin ella, la hora local del equipo del hub.
 */
export function computeNextRun(schedule: RoutineSchedule, afterMs: number, timezone?: string | null): number | null {
  if (schedule.kind === "interval") return afterMs + schedule.everyMinutes * 60_000;
  if (schedule.kind === "once") return schedule.at > afterMs ? schedule.at : null;
  const cron = new Cron(cronPattern(schedule)!, { paused: true, timezone: timezone ?? undefined });
  return cron.nextRun(new Date(afterMs))?.getTime() ?? null;
}

/** Comprueba la expresión cron y la zona horaria antes de guardar. Errores en inglés: los ve la app. */
export function validateSchedule(schedule: RoutineSchedule, timezone?: string | null): void {
  if (timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone });
    } catch {
      throw new DomainError("invalid", `Unknown time zone "${timezone}". Use an IANA name like America/Caracas.`);
    }
  }
  if (schedule.kind !== "cron") return;
  if (schedule.expr.trim().split(/\s+/).length !== 5) {
    throw new DomainError("invalid", "A cron expression has 5 fields: minute hour day-of-month month day-of-week.");
  }
  try {
    new Cron(schedule.expr, { paused: true, timezone: timezone ?? undefined });
  } catch (err) {
    throw new DomainError("invalid", `Invalid cron expression: ${(err as Error).message}`);
  }
}

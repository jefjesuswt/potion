// Lo que hay escrito en el editor de una rutina y su validación (RoutineForm.kt
// de Compose). `buildDraft` devuelve el borrador de `routine.save` o el primer
// error en palabras; el cron y la zona horaria los valida el hub al guardar.
import { formatLocalDateTime, pad2, parseLocalDateTime, type Clock, localStamp } from "./routineText.ts";
import type { RoutineAccess, RoutineDraft, RoutineMissedRuns, RoutineNotify, RoutineSchedule } from "./types.ts";

export type ScheduleKind = RoutineSchedule["kind"];
export const SCHEDULE_KINDS: Array<{ kind: ScheduleKind; label: string }> = [
  { kind: "daily", label: "Daily" },
  { kind: "weekly", label: "Weekly" },
  { kind: "interval", label: "Interval" },
  { kind: "cron", label: "Cron" },
  { kind: "once", label: "Once" },
];
export const DEFAULT_CRON = "0 9 * * 1-5";

export interface RoutineFields {
  id?: string;
  name: string;
  personaId: string;
  projectDir: string;
  prompt: string;
  kind: ScheduleKind;
  dayOfWeek: number;
  hour: string;
  minute: string;
  every: string;
  cron: string;
  once: string;
  timezone: string;
  access: RoutineAccess;
  missedRuns: RoutineMissedRuns;
  notify: RoutineNotify;
  /** No se edita aquí: una rutina nueva nace activa y se pausa desde su tarjeta. */
  enabled: boolean;
}

/** Una rutina nueva: días laborables a las 9, activa, solo lectura. */
export function newRoutineDraft(personaId: string): RoutineDraft {
  return {
    name: "",
    personaId,
    projectDir: null,
    prompt: "",
    schedule: { kind: "cron", expr: DEFAULT_CRON },
    enabled: true,
    timezone: null,
    access: { edits: false, web: false, commands: [] },
    missedRuns: "run_once",
    notify: "on_failure",
  };
}

export function fieldsOf(d: RoutineDraft, clock: Clock = localStamp): RoutineFields {
  const s = d.schedule;
  const [h, m] = s.kind === "daily" || s.kind === "weekly" ? [s.hour, s.minute] : [9, 0];
  return {
    id: d.id,
    name: d.name,
    personaId: d.personaId,
    projectDir: d.projectDir ?? "",
    prompt: d.prompt,
    kind: s.kind,
    dayOfWeek: s.kind === "weekly" ? s.dayOfWeek : 1,
    hour: String(h),
    minute: pad2(m),
    every: String(s.kind === "interval" ? s.everyMinutes : 60),
    cron: s.kind === "cron" ? s.expr : DEFAULT_CRON,
    once: s.kind === "once" ? formatLocalDateTime(s.at, clock) : "",
    timezone: d.timezone ?? "",
    access: d.access,
    missedRuns: d.missedRuns,
    notify: d.notify,
    enabled: d.enabled,
  };
}

const intIn = (raw: string, lo: number, hi: number): number | null => {
  const t = raw.trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= lo && n <= hi ? n : null;
};
const clamp = (raw: string, lo: number, hi: number, dflt: number): number => {
  const t = raw.trim();
  return /^\d+$/.test(t) ? Math.min(hi, Math.max(lo, Number(t))) : dflt;
};

/** El horario tal como va, para la vista previa en vivo; valores por defecto donde falte algo. */
export function previewSchedule(f: RoutineFields, now: number): RoutineSchedule {
  const h = clamp(f.hour, 0, 23, 9);
  const m = clamp(f.minute, 0, 59, 0);
  switch (f.kind) {
    case "daily":
      return { kind: "daily", hour: h, minute: m };
    case "weekly":
      return { kind: "weekly", dayOfWeek: Math.min(6, Math.max(0, f.dayOfWeek)), hour: h, minute: m };
    case "interval":
      return { kind: "interval", everyMinutes: clamp(f.every, 1, 10_080, 60) };
    case "cron":
      return { kind: "cron", expr: f.cron.trim() || DEFAULT_CRON };
    case "once":
      return { kind: "once", at: parseLocalDateTime(f.once) ?? now + 3_600_000 };
  }
}

/** Añade un comando a la lista (sin repetirlo). */
export function withCommand(f: RoutineFields, raw: string): RoutineFields {
  const cmd = raw.trim();
  if (!cmd || f.access.commands.includes(cmd)) return f;
  return { ...f, access: { ...f.access, commands: [...f.access.commands, cmd] } };
}

export function withoutCommand(f: RoutineFields, index: number): RoutineFields {
  return { ...f, access: { ...f.access, commands: f.access.commands.filter((_, i) => i !== index) } };
}

export type BuildResult = { ok: true; draft: RoutineDraft } | { ok: false; error: string };

export function buildDraft(f: RoutineFields): BuildResult {
  const bad = (error: string): BuildResult => ({ ok: false, error });
  const name = f.name.trim();
  if (!name) return bad("The routine needs a name.");
  if (!f.personaId.trim()) return bad("Pick a persona for the routine.");
  if (!f.prompt.trim()) return bad("Say what the routine should do.");
  let schedule: RoutineSchedule;
  if (f.kind === "daily" || f.kind === "weekly") {
    const h = intIn(f.hour, 0, 23);
    const m = intIn(f.minute, 0, 59);
    if (h === null) return bad("Check the schedule: hour 0–23");
    if (m === null) return bad("Check the schedule: minute 0–59");
    schedule =
      f.kind === "daily"
        ? { kind: "daily", hour: h, minute: m }
        : { kind: "weekly", dayOfWeek: Math.min(6, Math.max(0, f.dayOfWeek)), hour: h, minute: m };
  } else if (f.kind === "interval") {
    const every = intIn(f.every, 1, 10_080);
    if (every === null) return bad("Check the schedule: minutes 1–10080");
    schedule = { kind: "interval", everyMinutes: every };
  } else if (f.kind === "cron") {
    if (!f.cron.trim()) return bad("Check the schedule: write a cron expression");
    schedule = { kind: "cron", expr: f.cron.trim() };
  } else {
    const at = parseLocalDateTime(f.once);
    if (at === null) return bad("Check the schedule: use YYYY-MM-DD HH:MM");
    schedule = { kind: "once", at };
  }
  return {
    ok: true,
    draft: {
      ...(f.id ? { id: f.id } : {}),
      name,
      personaId: f.personaId.trim(),
      projectDir: f.projectDir.trim() || null,
      prompt: f.prompt,
      schedule,
      enabled: f.enabled,
      timezone: f.timezone.trim() || null,
      access: f.access,
      missedRuns: f.missedRuns,
      notify: f.notify,
    },
  };
}

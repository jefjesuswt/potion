// Textos de una rutina, sin interfaz (docs/features/rutinas.md): el horario en
// palabras y su cron, el estado de la tarjeta, la próxima corrida y la última.
// Mismas frases que Compose (app/ui/.../routines/RoutineText.kt) y GPUI.
import { ago } from "../board/loop.ts";
import type { Tone } from "../kit/Chip.tsx";
import type { Routine, RoutineMissedRuns, RoutineNotify, RoutineRun, RoutineRunStatus, RoutineSchedule } from "./types.ts";

export const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK_DAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const OVERDUE_MS = 15 * 60_000;

/** Fecha y hora en la zona del dispositivo (inyectable en tests). */
export interface LocalStamp {
  year: number;
  month: number; // 1..12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sun
  epochDay: number; // días locales desde 1970, para comparar «hoy» y «mañana»
}
export type Clock = (epochMs: number) => LocalStamp;

export const localStamp: Clock = (ms) => {
  const d = new Date(ms);
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    weekday: d.getDay(),
    epochDay: Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000),
  };
};

export const pad2 = (n: number): string => String(n).padStart(2, "0");
const hm = (h: number, m: number): string => `${pad2(h)}:${pad2(m)}`;

/** «Dec 4 at 10:00» en la hora del dispositivo. */
export function formatLocalDay(ms: number, clock: Clock = localStamp): string {
  const d = clock(ms);
  return `${MONTHS[d.month - 1]} ${d.day} at ${hm(d.hour, d.minute)}`;
}

/** «2026-12-04 10:00», la forma que acepta el editor para «Once». */
export function formatLocalDateTime(ms: number, clock: Clock = localStamp): string {
  const d = clock(ms);
  return `${d.year}-${pad2(d.month)}-${pad2(d.day)} ${hm(d.hour, d.minute)}`;
}

/** «2026-12-04 10:00» → epoch ms en hora local; null si no se entiende. */
export function parseLocalDateTime(raw: string): number | null {
  const m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})\s*$/.exec(raw);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  if (h > 23 || mi > 59 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(y, mo - 1, d, h, mi).getTime();
}

function everyMinutes(m: number): string {
  if (m === 1) return "Every minute";
  if (m === 60) return "Every hour";
  if (m % 60 === 0) return `Every ${m / 60} hours`;
  return `Every ${m} minutes`;
}

const intOf = (s: string): number | null => (/^\d+$/.test(s) ? Number(s) : null);

/** Los crones más comunes en palabras; el resto, null («Custom schedule»). */
function describeCron(expr: string): string | null {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const [min, hour, dom, mon, dow] = f as [string, string, string, string, string];
  if (dom !== "*" || mon !== "*") return null;
  const m = intOf(min);
  const h = intOf(hour);
  if (m !== null && h !== null) {
    const at = hm(h, m);
    if (dow === "*") return `Every day at ${at}`;
    if (dow === "1-5") return `Weekdays at ${at}`;
    if (dow === "0,6" || dow === "6,0") return `Weekends at ${at}`;
    const d = intOf(dow);
    return d !== null && d <= 6 ? `Every ${WEEK_DAYS_LONG[d]} at ${at}` : null;
  }
  if (dow !== "*") return null;
  if (min === "*" && hour === "*") return "Every minute";
  if (min.startsWith("*/") && hour === "*") {
    const n = intOf(min.slice(2));
    return n !== null ? everyMinutes(n) : null;
  }
  if (min === "0" && hour.startsWith("*/")) {
    const n = intOf(hour.slice(2));
    return n !== null ? `Every ${n} hours` : null;
  }
  return null;
}

/** El horario en palabras: «Every day at 09:00», «Every Friday at 17:30», «Every 2 hours», «Weekdays at 09:00». */
export function describeSchedule(s: RoutineSchedule, clock: Clock = localStamp): string {
  switch (s.kind) {
    case "daily":
      return `Every day at ${hm(s.hour, s.minute)}`;
    case "weekly":
      return `Every ${WEEK_DAYS_LONG[s.dayOfWeek] ?? "?"} at ${hm(s.hour, s.minute)}`;
    case "interval":
      return everyMinutes(s.everyMinutes);
    case "cron":
      return describeCron(s.expr) ?? "Custom schedule";
    case "once":
      return `Once on ${formatLocalDay(s.at, clock)}`;
  }
}

/** El cron equivalente que se enseña debajo; null para intervalo y una vez. */
export function cronOf(s: RoutineSchedule): string | null {
  if (s.kind === "daily") return `${s.minute} ${s.hour} * * *`;
  if (s.kind === "weekly") return `${s.minute} ${s.hour} * * ${s.dayOfWeek}`;
  if (s.kind === "cron") return s.expr.trim();
  return null;
}

export type CardState = "Running" | "Paused" | "Failing" | "Overdue" | "Done";
export const CARD_STATE_TONE: Record<CardState, Tone> = {
  Running: "info",
  Paused: "neutral",
  Failing: "err",
  Overdue: "warn",
  Done: "neutral",
};

/** Estado que merece pastilla. Activa y sin novedad no la lleva: el interruptor ya lo dice. */
export function cardState(r: Routine, now: number): CardState | null {
  if (r.lastStatus === "running") return "Running";
  if (!r.enabled) return "Paused";
  if (r.failureStreak >= 2) return "Failing";
  if (r.schedule.kind === "once" && r.nextRunAt === null && r.lastRunAt !== null) return "Done";
  if (r.nextRunAt !== null && now - r.nextRunAt > OVERDUE_MS) return "Overdue";
  return null;
}

export function runStatusLabel(s: RoutineRunStatus): string {
  return { running: "Running", success: "Succeeded", error: "Failed", interrupted: "Interrupted", missed: "Missed" }[s];
}

export function runStatusTone(s: RoutineRunStatus): Tone {
  return { running: "info", success: "ok", error: "err", interrupted: "neutral", missed: "neutral" }[s] as Tone;
}

export function missedLabel(m: RoutineMissedRuns): string {
  return m === "skip" ? "Missed runs: skip" : "Missed runs: run once on wake";
}

export function notifyLabel(n: RoutineNotify): string {
  if (n === "always") return "Result: always notify";
  if (n === "never") return "Result: no notification";
  return "Result: notify on failure";
}

/** «5 min», «3 h», «2 d». */
export function durationShort(mins: number): string {
  if (mins <= 0) return "now";
  if (mins < 60) return `${mins} min`;
  if (mins < 60 * 24) return `${Math.floor(mins / 60)} h`;
  return `${Math.floor(mins / (60 * 24))} d`;
}

export function runDuration(ms: number): string {
  return ms < 60_000 ? `${Math.max(1, Math.floor(ms / 1000))} s` : durationShort(Math.floor(ms / 60_000));
}

/** «Next in 2 h», «Next tomorrow at 17:30», «Next Fri at 17:30», «Overdue since 09:00» o «No next run». */
export function nextRunLabel(nextRunAt: number | null, now: number, clock: Clock = localStamp): string {
  if (nextRunAt === null) return "No next run";
  const diffMin = Math.trunc((nextRunAt - now) / 60_000);
  if (now - nextRunAt > OVERDUE_MS) {
    const d = clock(nextRunAt);
    return `Overdue since ${hm(d.hour, d.minute)}`;
  }
  if (diffMin <= 0) return "Next run soon";
  const a = clock(now);
  const b = clock(nextRunAt);
  const days = b.epochDay - a.epochDay;
  const at = hm(b.hour, b.minute);
  if (diffMin < 6 * 60 || days === 0) return `Next in ${durationShort(diffMin)}`;
  if (days === 1) return `Next tomorrow at ${at}`;
  if (days >= 2 && days <= 6) return `Next ${WEEK_DAYS[b.weekday]} at ${at}`;
  return `Next in ${durationShort(diffMin)}`;
}

/** La línea de próxima corrida de la tarjeta: pausada, con zona propia («· your time») o tal cual. */
export function nextLine(r: Routine, now: number, clock: Clock = localStamp): string {
  if (!r.enabled) return "No next run";
  const label = nextRunLabel(r.nextRunAt, now, clock);
  return r.timezone ? `${label} · your time` : label;
}

/** «Last run 14 h ago · 42 s · "2 minor bumps"», o «Never run yet». */
export function lastRunLine(r: Routine, now: number): string {
  if (r.lastRunAt === null) return "Never run yet";
  const parts = [`Last run ${ago(r.lastRunAt, now)}`];
  if (r.lastDurationMs !== null) parts.push(runDuration(r.lastDurationMs));
  const first = r.lastSummary?.trim().split("\n")[0]?.trim();
  if (first) parts.push(`"${first.length > 90 ? `${first.slice(0, 90)}…` : first}"`);
  return parts.join(" · ");
}

/** «Kai · Worker · demo-app», o «No environment» sin carpeta. */
export function whoLine(r: Routine, persona: { name: string; role?: string } | undefined, role: (r: string) => string): string {
  const folder = r.projectDir ? (r.projectDir.replace(/\/+$/, "").split("/").pop() ?? r.projectDir) : "No environment";
  return [persona?.name ?? r.personaId, persona?.role ? role(persona.role) : null, folder].filter(Boolean).join(" · ");
}

/** Título de la sesión de la corrida (sin el prefijo «Persona · »), o «Run». */
export function runTitle(run: RoutineRun, sessions: Array<{ id: string; title: string }>): string {
  const t = run.sessionId ? sessions.find((s) => s.id === run.sessionId)?.title : undefined;
  if (!t) return "Run";
  const i = t.indexOf(" · ");
  return (i >= 0 ? t.slice(i + 3) : t).trim() || "Run";
}

/** «5 min ago · manual · 17 s»: cuándo, quién la disparó y cuánto duró. */
export function runMeta(run: RoutineRun, now: number): string {
  return [
    ago(run.startedAt, now),
    run.trigger === "manual" ? "manual" : "scheduled",
    run.endedAt !== null ? runDuration(Math.max(0, run.endedAt - run.startedAt)) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

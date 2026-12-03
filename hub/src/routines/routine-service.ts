import type { HubBus } from "../hub-events.ts";
import type { Actor, Routine, RoutineDraft, RoutineRun, RoutineTrigger, SessionSummary } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { RoutineRepository } from "../store/routine-repository.ts";
import { computeNextRun, validateSchedule } from "./routine-schedule.ts";
import { RECENT_RUNS, withStats } from "./routine-stats.ts";

/** Si una rutina con `missedRuns: "skip"` lleva más que esto vencida, se anota como perdida y no corre. */
const MISSED_GRACE_MS = 5 * 60_000;

export type RoutineServiceDeps = {
  store: RoutineRepository;
  personas: { exists(id: string): boolean };
  sessions: {
    start(input: { personaId: string; projectDir?: string; title?: string; text?: string }, actor: Actor): SessionSummary | Promise<SessionSummary>;
  };
  bus: HubBus;
  now?: () => number;
  newId?: () => string;
  tickMs?: number;
};

/**
 * Scheduler de rutinas programadas por persona (docs/decisions/0036):
 * guarda la configuración y el historial en SQLite, lanza sesiones cuando toca o a mano (`routine.run`),
 * y actualiza la corrida con el resumen al cerrarse el turno.
 */
export class RoutineService {
  private readonly inFlight = new Map<string, { routineId: string; runId: string }>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private offTurn: (() => void) | null = null;
  private readonly now: () => number;
  private readonly newId: () => string;

  constructor(private readonly d: RoutineServiceDeps) {
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
  }

  start(): void {
    if (this.offTurn) return;
    this.offTurn = this.d.bus.on("session.turn_ended", ({ sessionId, outcome, lastText }) => {
      const ref = this.inFlight.get(sessionId);
      if (!ref) return;
      this.inFlight.delete(sessionId);
      const run = this.d.store.getRun(ref.runId);
      const t = this.now();
      if (run) {
        this.d.store.saveRun({ ...run, status: outcome, endedAt: t, summary: lastText || null });
      }
      const routine = this.d.store.get(ref.routineId);
      if (routine) {
        const updated: Routine = { ...routine, lastStatus: outcome, updatedAt: t };
        this.d.store.save(updated);
        this.emitChanged(updated);
        this.notify(updated, outcome, lastText);
      }
    });
    this.timer = setInterval(() => void this.tick(), this.d.tickMs ?? 30_000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.offTurn?.();
    this.offTurn = null;
    this.inFlight.clear();
  }

  list(personaId?: string): Routine[] {
    return this.d.store.list(personaId).map((r) => this.stats(r));
  }

  /** La rutina cuya corrida está en esa sesión, para responder sola a sus permisos. */
  routineForSession(sessionId: string): Routine | null {
    const ref = this.inFlight.get(sessionId);
    return ref ? this.d.store.get(ref.routineId) : null;
  }

  runs(routineId: string, limit = 20): RoutineRun[] {
    this.requireRoutine(routineId);
    return this.d.store.listRuns(routineId, limit);
  }

  save(draft: RoutineDraft): Routine {
    if (!this.d.personas.exists(draft.personaId)) {
      throw new DomainError("not_found", `Persona "${draft.personaId}" not found.`);
    }
    const existing = draft.id ? this.requireRoutine(draft.id) : null;
    const timezone = draft.timezone === undefined ? (existing?.timezone ?? null) : draft.timezone;
    validateSchedule(draft.schedule, timezone);
    const t = this.now();
    const routine: Routine = {
      id: existing?.id ?? this.newId(),
      name: draft.name,
      personaId: draft.personaId,
      projectDir: draft.projectDir ?? null,
      prompt: draft.prompt,
      schedule: draft.schedule,
      enabled: draft.enabled,
      lastRunAt: existing?.lastRunAt ?? null,
      nextRunAt: draft.enabled ? computeNextRun(draft.schedule, t, timezone) : null,
      lastStatus: existing?.lastStatus ?? null,
      timezone,
      access: draft.access ?? existing?.access ?? { edits: false, web: false, commands: [] },
      missedRuns: draft.missedRuns ?? existing?.missedRuns ?? "run_once",
      notify: draft.notify ?? existing?.notify ?? "on_failure",
      recent: [],
      failureStreak: 0,
      lastSummary: null,
      lastDurationMs: null,
      createdAt: existing?.createdAt ?? t,
      updatedAt: t,
    };
    this.d.store.save(routine);
    return this.emitChanged(routine);
  }

  delete(routineId: string): void {
    if (!this.d.store.delete(routineId)) throw new DomainError("not_found", `Routine "${routineId}" not found.`);
    for (const [sid, ref] of this.inFlight) {
      if (ref.routineId === routineId) this.inFlight.delete(sid);
    }
    this.d.bus.emit("routine.deleted", { routineId });
  }

  async runNow(routineId: string, trigger: RoutineTrigger = "manual"): Promise<RoutineRun> {
    const routine = this.requireRoutine(routineId);
    const t = this.now();
    let run: RoutineRun = {
      id: this.newId(),
      routineId: routine.id,
      sessionId: null,
      trigger,
      status: "running",
      startedAt: t,
      endedAt: null,
      summary: null,
      error: null,
    };
    this.d.store.saveRun(run);
    let updated: Routine = {
      ...routine,
      lastRunAt: t,
      lastStatus: "running",
      nextRunAt: routine.enabled ? computeNextRun(routine.schedule, t, routine.timezone) : null,
      updatedAt: t,
    };
    this.d.store.save(updated);
    this.emitChanged(updated);

    try {
      const session = await this.d.sessions.start(
        { personaId: routine.personaId, projectDir: routine.projectDir ?? undefined, title: routine.name, text: routine.prompt },
        { kind: "human" },
      );
      run = { ...run, sessionId: session.id };
      this.d.store.saveRun(run);
      this.inFlight.set(session.id, { routineId: routine.id, runId: run.id });
      return run;
    } catch (err) {
      const end = this.now();
      const message = err instanceof Error ? err.message : String(err);
      run = { ...run, status: "error", endedAt: end, error: message };
      this.d.store.saveRun(run);
      updated = { ...updated, lastStatus: "error", updatedAt: end };
      this.d.store.save(updated);
      this.emitChanged(updated);
      this.notify(updated, "error", message);
      return run;
    }
  }

  /** Ejecuta las rutinas habilitadas cuya próxima fecha ya venció (evita solapar corridas de la misma rutina). */
  async tick(): Promise<RoutineRun[]> {
    const now = this.now();
    const active = new Set([...this.inFlight.values()].map((v) => v.routineId));
    const due = this.d.store.list().filter((r) => r.enabled && r.nextRunAt !== null && r.nextRunAt <= now && !active.has(r.id));
    const launched: RoutineRun[] = [];
    for (const r of due) {
      if (r.missedRuns === "skip" && now - r.nextRunAt! > MISSED_GRACE_MS) launched.push(this.markMissed(r, now));
      else launched.push(await this.runNow(r.id, "schedule"));
    }
    return launched;
  }

  /** Le tocaba mientras el hub estaba apagado y la rutina dice «skip»: se anota y se pasa a la siguiente. */
  private markMissed(r: Routine, now: number): RoutineRun {
    const run: RoutineRun = {
      id: this.newId(), routineId: r.id, sessionId: null, trigger: "schedule", status: "missed",
      startedAt: r.nextRunAt!, endedAt: r.nextRunAt!, summary: null, error: null,
    };
    this.d.store.saveRun(run);
    const updated: Routine = { ...r, nextRunAt: computeNextRun(r.schedule, now, r.timezone), updatedAt: now };
    this.d.store.save(updated);
    this.emitChanged(updated);
    return run;
  }

  private stats(r: Routine): Routine {
    return withStats(r, this.d.store.listRuns(r.id, RECENT_RUNS));
  }

  private emitChanged(r: Routine): Routine {
    const full = this.stats(r);
    this.d.bus.emit("routine.changed", full);
    return full;
  }

  /** Aviso al terminar, según `notify`. Va como `notice`, que la app muestra y el push puede reenviar. */
  private notify(r: Routine, outcome: string, text: string): void {
    const failed = outcome !== "success";
    if (r.notify === "never" || (r.notify === "on_failure" && !failed)) return;
    const head = failed ? `Routine «${r.name}» failed` : `Routine «${r.name}» finished`;
    const detail = text.trim().split("\n")[0]?.slice(0, 160) ?? "";
    this.d.bus.emit("notice", { level: failed ? "error" : "info", message: detail ? `${head}: ${detail}` : head });
  }

  private requireRoutine(id: string): Routine {
    const r = this.d.store.get(id);
    if (!r) throw new DomainError("not_found", `Routine "${id}" not found.`);
    return r;
  }
}

import type { HubBus } from "../hub-events.ts";
import type { Actor, Routine, RoutineDraft, RoutineRun, RoutineTrigger, SessionSummary } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { RoutineRepository } from "../store/routine-repository.ts";
import { computeNextRun, validateSchedule } from "./routine-schedule.ts";
import { RoutineRunTracker } from "./routine-run-tracker.ts";
import { RoutineScheduler } from "./routine-scheduler.ts";
import { RECENT_RUNS, withStats } from "./routine-stats.ts";

export type RoutineServiceDeps = {
  store: RoutineRepository;
  personas: { exists(id: string): boolean };
  sessions: {
    start(input: { personaId: string; projectDir?: string; title?: string; text?: string; startedBy: "routine" }, actor: Actor): SessionSummary | Promise<SessionSummary>;
  };
  bus: HubBus;
  now?: () => number;
  newId?: () => string;
  tickMs?: number;
};

/**
 * Rutinas programadas por persona (docs/decisions/0036): guarda la configuración y el historial en SQLite
 * y lanza sesiones a mano (`routine.run`). Cuándo toca, lo decide RoutineScheduler; el cierre de cada
 * corrida, RoutineRunTracker.
 */
export class RoutineService {
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly tracker: RoutineRunTracker;
  private readonly scheduler: RoutineScheduler;

  constructor(private readonly d: RoutineServiceDeps) {
    this.now = d.now ?? Date.now;
    this.newId = d.newId ?? (() => crypto.randomUUID());
    const publish = (r: Routine) => this.emitChanged(r);
    this.tracker = new RoutineRunTracker({ store: d.store, bus: d.bus, now: this.now, publish });
    this.scheduler = new RoutineScheduler({
      store: d.store,
      now: this.now,
      newId: this.newId,
      tickMs: d.tickMs,
      activeRoutineIds: () => this.tracker.activeRoutineIds(),
      run: (id, trigger) => this.runNow(id, trigger),
      publish,
    });
  }

  start(): void {
    this.tracker.start();
    this.scheduler.start();
  }

  stop(): void {
    this.scheduler.stop();
    this.tracker.stop();
  }

  list(personaId?: string): Routine[] {
    return this.d.store.list(personaId).map((r) => this.stats(r));
  }

  /** La rutina cuya corrida está en esa sesión, para responder sola a sus permisos. */
  routineForSession(sessionId: string): Routine | null {
    const routineId = this.tracker.routineIdFor(sessionId);
    return routineId ? this.d.store.get(routineId) : null;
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
    this.tracker.forget(routineId);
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
        { personaId: routine.personaId, projectDir: routine.projectDir ?? undefined, title: routine.name, text: routine.prompt, startedBy: "routine" },
        { kind: "human" },
      );
      run = { ...run, sessionId: session.id };
      this.d.store.saveRun(run);
      this.tracker.track(session.id, routine.id, run.id);
      return run;
    } catch (err) {
      const end = this.now();
      const message = err instanceof Error ? err.message : String(err);
      run = { ...run, status: "error", endedAt: end, error: message };
      this.d.store.saveRun(run);
      updated = { ...updated, lastStatus: "error", updatedAt: end };
      this.d.store.save(updated);
      this.emitChanged(updated);
      this.tracker.notify(updated, "error", message);
      return run;
    }
  }

  /** Lanza ya las rutinas que vencieron (lo hace solo el reloj; los tests lo llaman a mano). */
  tick(): Promise<RoutineRun[]> {
    return this.scheduler.tick();
  }

  private stats(r: Routine): Routine {
    return withStats(r, this.d.store.listRuns(r.id, RECENT_RUNS));
  }

  private emitChanged(r: Routine): Routine {
    const full = this.stats(r);
    this.d.bus.emit("routine.changed", full);
    return full;
  }

  private requireRoutine(id: string): Routine {
    const r = this.d.store.get(id);
    if (!r) throw new DomainError("not_found", `Routine "${id}" not found.`);
    return r;
  }
}

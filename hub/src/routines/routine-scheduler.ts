import type { Routine, RoutineRun, RoutineTrigger } from "../protocol/index.ts";
import type { RoutineRepository } from "../store/routine-repository.ts";
import { computeNextRun } from "./routine-schedule.ts";

/** Si una rutina con `missedRuns: "skip"` lleva más que esto vencida, se anota como perdida y no corre. */
const MISSED_GRACE_MS = 5 * 60_000;
const DEFAULT_TICK_MS = 30_000;

export type RoutineSchedulerDeps = {
  store: RoutineRepository;
  now: () => number;
  newId: () => string;
  tickMs?: number;
  /** Rutinas con una corrida en marcha: no se vuelven a lanzar hasta que acabe. */
  activeRoutineIds(): Set<string>;
  run(routineId: string, trigger: RoutineTrigger): Promise<RoutineRun>;
  /** Avisa a los clientes del cambio de la rutina (con sus estadísticas). */
  publish(routine: Routine): Routine;
};

/** Reloj de las rutinas: cada [tickMs] lanza las que vencieron y anota como perdidas las que dicen «skip». */
export class RoutineScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly d: RoutineSchedulerDeps) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.d.tickMs ?? DEFAULT_TICK_MS);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Ejecuta las rutinas habilitadas cuya próxima fecha ya venció (evita solapar corridas de la misma rutina). */
  async tick(): Promise<RoutineRun[]> {
    const now = this.d.now();
    const active = this.d.activeRoutineIds();
    const due = this.d.store.list().filter((r) => r.enabled && r.nextRunAt !== null && r.nextRunAt <= now && !active.has(r.id));
    const launched: RoutineRun[] = [];
    for (const r of due) {
      if (r.missedRuns === "skip" && now - r.nextRunAt! > MISSED_GRACE_MS) launched.push(this.markMissed(r, now));
      else launched.push(await this.d.run(r.id, "schedule"));
    }
    return launched;
  }

  /** Le tocaba mientras el hub estaba apagado y la rutina dice «skip»: se anota y se pasa a la siguiente. */
  private markMissed(r: Routine, now: number): RoutineRun {
    const run: RoutineRun = {
      id: this.d.newId(), routineId: r.id, sessionId: null, trigger: "schedule", status: "missed",
      startedAt: r.nextRunAt!, endedAt: r.nextRunAt!, summary: null, error: null,
    };
    this.d.store.saveRun(run);
    const updated: Routine = { ...r, nextRunAt: computeNextRun(r.schedule, now, r.timezone), updatedAt: now };
    this.d.store.save(updated);
    this.d.publish(updated);
    return run;
  }
}

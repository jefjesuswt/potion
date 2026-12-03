import type { HubBus, HubEvents } from "../hub-events.ts";
import type { Routine } from "../protocol/index.ts";
import type { RoutineRepository } from "../store/routine-repository.ts";

export type RoutineRunTrackerDeps = {
  store: RoutineRepository;
  bus: HubBus;
  now: () => number;
  /** Avisa a los clientes del cambio de la rutina (con sus estadísticas). */
  publish(routine: Routine): Routine;
};

/**
 * Corridas en vuelo: qué sesión corre qué rutina. Al cerrarse el turno de esa sesión, guarda el resultado
 * y el resumen en la corrida y en la rutina, y avisa según su `notify`.
 */
export class RoutineRunTracker {
  private readonly inFlight = new Map<string, { routineId: string; runId: string }>();
  private offTurn: (() => void) | null = null;

  constructor(private readonly d: RoutineRunTrackerDeps) {}

  start(): void {
    if (this.offTurn) return;
    this.offTurn = this.d.bus.on("session.turn_ended", ({ sessionId, outcome, lastText }) => this.finish(sessionId, outcome, lastText));
  }

  stop(): void {
    this.offTurn?.();
    this.offTurn = null;
    this.inFlight.clear();
  }

  track(sessionId: string, routineId: string, runId: string): void {
    this.inFlight.set(sessionId, { routineId, runId });
  }

  /** Id de la rutina cuya corrida está en esa sesión, o undefined. */
  routineIdFor(sessionId: string): string | undefined {
    return this.inFlight.get(sessionId)?.routineId;
  }

  /** Rutinas con una corrida en marcha (no se solapan). */
  activeRoutineIds(): Set<string> {
    return new Set([...this.inFlight.values()].map((v) => v.routineId));
  }

  /** La rutina se borró: sus corridas en marcha dejan de seguirse. */
  forget(routineId: string): void {
    for (const [sid, ref] of this.inFlight) {
      if (ref.routineId === routineId) this.inFlight.delete(sid);
    }
  }

  /** Aviso al terminar, según `notify`. Va como `notice`, que la app muestra y el push puede reenviar. */
  notify(r: Routine, outcome: string, text: string): void {
    const failed = outcome !== "success";
    if (r.notify === "never" || (r.notify === "on_failure" && !failed)) return;
    const head = failed ? `Routine «${r.name}» failed` : `Routine «${r.name}» finished`;
    const detail = text.trim().split("\n")[0]?.slice(0, 160) ?? "";
    this.d.bus.emit("notice", { level: failed ? "error" : "info", message: detail ? `${head}: ${detail}` : head });
  }

  private finish(sessionId: string, outcome: HubEvents["session.turn_ended"]["outcome"], lastText: string): void {
    const ref = this.inFlight.get(sessionId);
    if (!ref) return;
    this.inFlight.delete(sessionId);
    const run = this.d.store.getRun(ref.runId);
    const t = this.d.now();
    if (run) {
      this.d.store.saveRun({ ...run, status: outcome, endedAt: t, summary: lastText || null });
    }
    const routine = this.d.store.get(ref.routineId);
    if (routine) {
      const updated: Routine = { ...routine, lastStatus: outcome, updatedAt: t };
      this.d.store.save(updated);
      this.d.publish(updated);
      this.notify(updated, outcome, lastText);
    }
  }
}

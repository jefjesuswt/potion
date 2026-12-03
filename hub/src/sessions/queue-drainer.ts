import type { SessionRecord } from "../store/session-repository.ts";
import type { LiveSessions, SessionLookup } from "./live-sessions.ts";
import type { Admission, SessionScheduler } from "./session-scheduler.ts";
import type { QueuedStart } from "./session-queue.ts";

export type QueueDrainerDeps = {
  live: LiveSessions;
  scheduler: SessionScheduler;
  sessions: SessionLookup;
  /** Detiene una sesión para dejar sitio, sin volver a vaciar la cola (conserva su conversación). */
  pause(sessionId: string): void;
  /** Arranca una sesión que esperaba en cola. Si falla, la sesión termina en error y la cola sigue. */
  startQueued(record: SessionRecord, item: QueuedStart): void;
};

/**
 * Capacidad de las sesiones: admite según el límite de cada runtime, pausa la sesión en reposo más
 * antigua cuando falta hueco y arranca las encoladas en cuanto lo hay.
 */
export class QueueDrainer {
  constructor(private readonly d: QueueDrainerDeps) {}

  /** Admite una sesión del runtime en su límite; sin hueco, pausa sesiones en reposo de ese runtime (o cualquiera si falta RAM). */
  admit(runtime: string): Admission {
    const check = () => this.d.scheduler.admit(this.d.live.countFor(runtime), runtime, this.d.live.size);
    let admission = check();
    while (!admission.ok && admission.kind !== "closed") {
      const targetRuntime = admission.kind === "limit" ? runtime : undefined;
      if (!this.pauseOldestIdle(targetRuntime)) break;
      admission = check();
    }
    return admission;
  }

  /** Para reanudar: hay hueco (pausando si hace falta) o se rechaza; no se encola. */
  requireSlot(runtime: string): void {
    if (!this.admit(runtime).ok) this.d.scheduler.requireSlot(this.d.live.countFor(runtime), runtime);
  }

  /**
   * Arranca sesiones encoladas mientras haya hueco en su runtime; si algún runtime espera y no tiene hueco,
   * pausa una sesión idle de ese mismo runtime para liberarlo. Una que falla no detiene a las demás.
   */
  drain(): void {
    for (;;) {
      const next = this.d.scheduler.next((r) => this.d.live.countFor(r));
      if (!next) {
        const paused = this.d.scheduler.waitingRuntimes().some((r) => this.pauseOldestIdle(r));
        if (paused) continue;
        return;
      }
      const record = this.d.sessions.get(next.sessionId);
      if (!record || record.state !== "queued" || record.nodeId) continue;
      this.d.startQueued(record, next);
    }
  }

  /**
   * Una sesión en reposo (idle) ocupa hueco en su runtime sin gastar cuota. Para dejar sitio se detiene la
   * que lleva más tiempo quieta de ese runtime (o de cualquiera si [runtime] es undefined por falta de RAM);
   * conserva su conversación y se reanuda al escribirle.
   * shortcut: se pausa al instante, sin margen; añadir margen mínimo si el coordinador y sus workers se pausan demasiado entre sí.
   */
  private pauseOldestIdle(runtime?: string): boolean {
    const oldest = this.d.live.oldestIdle(runtime);
    if (!oldest) return false;
    this.d.pause(oldest.id);
    this.d.scheduler.paused(oldest.title);
    return true;
  }
}

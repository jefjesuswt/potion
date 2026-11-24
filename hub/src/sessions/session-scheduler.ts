import type { HubBus } from "../hub-events.ts";
import type { CapacityGuard } from "./capacity-guard.ts";
import { SessionError } from "./session-error.ts";
import { SessionQueue, type QueuedStart } from "./session-queue.ts";

export type Admission = { ok: true } | { ok: false; kind: "limit" | "memory" | "closed"; reason: string; queueable: boolean };

/**
 * Admisión de sesiones: decide si una sesión arranca ya, espera en cola o se rechaza según el límite
 * de su runtime y la RAM libre, y entrega la siguiente sesión de la cola cuyo runtime tenga hueco.
 */
export class SessionScheduler {
  private readonly queue = new SessionQueue();
  private closed = false;

  constructor(
    private readonly capacity: CapacityGuard,
    private readonly bus: HubBus,
  ) {}

  /**
   * Sin hueco: por límite de runtime, solo se encola si hay alguna sesión viva de ese runtime que vaya
   * a liberar sitio; por RAM, si hay cualquier sesión viva. Apagándose, nada entra.
   */
  admit(liveForRuntime: number, runtime = "claude", totalLive = liveForRuntime): Admission {
    if (this.closed) return { ok: false, kind: "closed", reason: "The hub is shutting down.", queueable: false };
    const c = this.capacity.check(liveForRuntime, runtime);
    if (c.ok) return c;
    const queueable = c.kind === "limit" ? liveForRuntime > 0 : totalLive > 0;
    return { ok: false, kind: c.kind, reason: c.reason, queueable };
  }

  /** Para reanudar: no se encola, o hay hueco ahora o se rechaza. */
  requireSlot(liveForRuntime: number, runtime = "claude"): void {
    const c = this.capacity.check(liveForRuntime, runtime);
    if (!c.ok) throw new SessionError("capacity", c.reason);
  }

  enqueue(item: QueuedStart, title: string, reason: string): void {
    const position = this.queue.enqueue(item);
    this.bus.emit("notice", { level: "info", message: `${title}: queued (position ${position}). ${reason}` });
  }

  /** Se pausó una sesión en reposo para dejar sitio: se avisa, porque desde fuera parece que se detuvo sola. */
  paused(title: string): void {
    this.bus.emit("notice", { level: "info", message: `${title}: paused to free a slot. Write to it to resume.` });
  }

  /** Runtimes con sesiones esperando en cola (vacío si el hub se apaga). */
  waitingRuntimes(): string[] {
    return this.closed ? [] : this.queue.waitingRuntimes();
  }

  remove(sessionId: string): void {
    this.queue.remove(sessionId);
  }

  /** La siguiente sesión en cola cuyo runtime tiene hueco y RAM ahora, si la hay. */
  next(liveFor: (runtime: string) => number): QueuedStart | undefined {
    if (this.closed || !this.queue.size) return undefined;
    return this.queue.shiftMatching((runtime) => this.capacity.check(liveFor(runtime), runtime).ok);
  }

  /** Apagado: no se arranca nada más y se devuelve lo que quedaba en cola. */
  close(): QueuedStart[] {
    this.closed = true;
    const pending: QueuedStart[] = [];
    for (let item = this.queue.shift(); item; item = this.queue.shift()) pending.push(item);
    return pending;
  }
}

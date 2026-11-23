import type { HubBus } from "../hub-events.ts";
import type { CapacityGuard } from "./capacity-guard.ts";
import { SessionError } from "./session-error.ts";
import { SessionQueue, type QueuedStart } from "./session-queue.ts";

export type Admission = { ok: true } | { ok: false; reason: string; queueable: boolean };

/**
 * Admisión de sesiones: decide si una sesión arranca ya, espera en cola o se rechaza,
 * y entrega la siguiente de la cola cuando se libera un hueco.
 */
export class SessionScheduler {
  private readonly queue = new SessionQueue();
  private closed = false;

  constructor(
    private readonly capacity: CapacityGuard,
    private readonly bus: HubBus,
  ) {}

  /** Sin hueco, solo se puede encolar si hay alguna sesión viva que lo vaya a liberar. Apagándose, nada entra. */
  admit(liveSessions: number): Admission {
    if (this.closed) return { ok: false, reason: "The hub is shutting down.", queueable: false };
    const c = this.capacity.check(liveSessions);
    return c.ok ? c : { ok: false, reason: c.reason, queueable: liveSessions > 0 };
  }

  /** Para reanudar: no se encola, o hay hueco ahora o se rechaza. */
  requireSlot(liveSessions: number): void {
    const c = this.capacity.check(liveSessions);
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

  /** Cuántas sesiones esperan en la cola (ninguna si el hub se apaga). */
  get waiting(): number {
    return this.closed ? 0 : this.queue.size;
  }

  remove(sessionId: string): void {
    this.queue.remove(sessionId);
  }

  /** La siguiente sesión que puede arrancar ahora, si la hay. */
  next(liveSessions: number): QueuedStart | undefined {
    if (this.closed || !this.queue.size || !this.capacity.check(liveSessions).ok) return undefined;
    return this.queue.shift();
  }

  /** Apagado: no se arranca nada más y se devuelve lo que quedaba en cola. */
  close(): QueuedStart[] {
    this.closed = true;
    const pending: QueuedStart[] = [];
    for (let item = this.queue.shift(); item; item = this.queue.shift()) pending.push(item);
    return pending;
  }
}

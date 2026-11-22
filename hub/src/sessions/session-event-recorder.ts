import { EPHEMERAL_KINDS, type SessionEvent } from "../protocol/index.ts";
import type { HubBus } from "../hub-events.ts";
import type { EventRepository } from "../store/event-repository.ts";

/** Guarda un evento de sesión en el log (salvo los efímeros) y lo publica en el bus. */
export class SessionEventRecorder {
  constructor(
    private readonly events: EventRepository,
    private readonly bus: HubBus,
    private readonly now: () => number = Date.now,
  ) {}

  record(sessionId: string, event: SessionEvent): void {
    const ts = this.now();
    const seq = EPHEMERAL_KINDS.has(event.kind) ? null : this.events.append(sessionId, ts, event);
    this.bus.emit("session.event", { seq, sessionId, ts, event });
  }
}

import type { PushPayload } from "../protocol/push.ts";

/** Puerto hacia un servicio de notificaciones push (WebSocket en (a), ntfy en modo antiguo). */
export interface PushNotifier {
  send(payload: PushPayload): Promise<void>;
  /** Retira una notificación ya enviada (se resolvió desde la app). */
  retract(tag: string): Promise<void>;
}

/** Abanico a varios transportes: WebSocket + ntfy conviven (0052 §1). Un fallo no calla al otro. */
export class CompositeNotifier implements PushNotifier {
  constructor(private readonly notifiers: PushNotifier[]) {}

  async send(payload: PushPayload): Promise<void> {
    await this.fanout((n) => n.send(payload));
  }

  async retract(tag: string): Promise<void> {
    await this.fanout((n) => n.retract(tag));
  }

  private async fanout(call: (n: PushNotifier) => Promise<void>): Promise<void> {
    const errors: unknown[] = [];
    for (const n of this.notifiers) {
      try {
        await call(n);
      } catch (err) {
        errors.push(err);
      }
    }
    if (errors.length === this.notifiers.length && errors.length > 0) throw errors[0];
    if (errors.length > 0) console.warn("[push] un transporte falló", errors[0]);
  }
}

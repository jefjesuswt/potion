import type { Presence } from "../api/presence.ts";
import type { PushPayload } from "../protocol/push.ts";
import type { PushNotifier } from "./push-notifier.ts";

/**
 * Cable hacia los WebSocket ya abiertos. Lo implementa la raíz (app.ts), que es la
 * única que puede serializar sobres del transporte; este módulo solo elige a quién.
 */
export type PushWire = {
  pushNotify(payload: PushPayload, to: object[]): void;
  pushCancel(tag: string, to: object[]): void;
};

/**
 * Opción (a) de la 0052: `push.notify` y `push.cancel` por el WebSocket que ya está
 * abierto, solo a conexiones Android en segundo plano. Sin proveedor externo.
 */
export class WebSocketNotifier implements PushNotifier {
  constructor(
    private readonly presence: Presence,
    private readonly wire: PushWire,
  ) {}

  async send(payload: PushPayload): Promise<void> {
    this.wire.pushNotify(payload, this.presence.androidBackground());
  }

  async retract(tag: string): Promise<void> {
    this.wire.pushCancel(tag, this.presence.androidAll());
  }

  /** Aviso de prueba (`push.test`): llega a todos los Android aunque estén en primer plano. */
  async broadcast(payload: PushPayload): Promise<void> {
    this.wire.pushNotify(payload, this.presence.androidAll());
  }
}

import type { PushPayload } from "../../src/protocol/push.ts";
import type { PushNotifier } from "../../src/push/push-notifier.ts";

/** Notificador falso: guarda lo que se habría enviado al transporte. */
export class FakeNotifier implements PushNotifier {
  readonly sent: PushPayload[] = [];
  readonly retracted: string[] = [];

  async send(payload: PushPayload): Promise<void> {
    this.sent.push(payload);
  }

  async retract(tag: string): Promise<void> {
    this.retracted.push(tag);
  }
}

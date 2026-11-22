import type { PushMessage, PushNotifier } from "../../src/push/push-notifier.ts";

/** Notificador falso: guarda lo que se habría enviado a ntfy. */
export class FakeNotifier implements PushNotifier {
  readonly sent: PushMessage[] = [];
  readonly retracted: string[] = [];

  async send(message: PushMessage): Promise<void> {
    this.sent.push(message);
  }

  async retract(sequenceId: string): Promise<void> {
    this.retracted.push(sequenceId);
  }
}

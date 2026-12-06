import type { PushStatus } from "../protocol/push.ts";
import type { PushDetail } from "./push-dispatcher.ts";

export type PushHandlersDeps = {
  detail: PushDetail;
  transport: PushStatus["transport"];
  /** Aviso de prueba: por el transporte activo aunque la app esté abierta (no respeta presencia). */
  sendTest: () => Promise<void>;
};

/** `push.test` / `push.status` (0052 §9). Sin secretos en las respuestas. */
export function pushHandlers(d: PushHandlersDeps) {
  return {
    "push.test": async (): Promise<null> => {
      await d.sendTest();
      return null;
    },
    "push.status": async (): Promise<PushStatus> => ({
      transport: d.transport,
      detail: d.detail,
      connected: d.transport !== "none",
    }),
  };
}

/** Notificador que usa `push.test` para el aviso de prueba (ignora la presencia). */
export function testPayload(now = Date.now()): Parameters<import("./push-notifier.ts").PushNotifier["send"]>[0] {
  return {
    v: 1,
    kind: "notice",
    title: "Potion",
    body: "Test notification from your hub.",
    tag: `test:${now}`,
    priority: 3,
    actions: [],
    tags: [],
  };
}

import { PushRegistration, type PushStatus } from "../protocol/push.ts";
import type { PushDetail } from "./push-dispatcher.ts";
import type { PushNotifier } from "./push-notifier.ts";
import type { PushRegistry } from "./push-registry.ts";

export type PushHandlersDeps = {
  detail: PushDetail;
  transport: PushStatus["transport"];
  /** Aviso de prueba: por el transporte activo aunque la app esté abierta (no respeta presencia). */
  sendTest: () => Promise<void>;
  registry: PushRegistry;
};

/**
 * `push.test` / `push.status` / `push.register` / `push.unregister` (0052 §9).
 * El registro solo sirve a transportes futuros (b/c/d); la opción (a) no lo usa.
 */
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
    "push.register": async (payload: unknown): Promise<{ registrationId: string }> => {
      const reg = PushRegistration.parse(payload);
      return { registrationId: d.registry.register(reg).registrationId };
    },
    "push.unregister": async (payload: unknown): Promise<null> => {
      const parsed = (payload ?? {}) as { registrationId?: unknown };
      if (typeof parsed.registrationId !== "string" || !parsed.registrationId) throw new Error("Invalid registrationId.");
      d.registry.unregister(parsed.registrationId);
      return null;
    },
  };
}

/** Notificador que usa `push.test` para el aviso de prueba (ignora la presencia). */
export function testPayload(now = Date.now()): Parameters<PushNotifier["send"]>[0] {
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

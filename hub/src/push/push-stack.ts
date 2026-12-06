import type { HttpRoute } from "../api/http-route.ts";
import type { Presence } from "../api/presence.ts";
import type { HubBus } from "../hub-events.ts";
import type { PermissionBroker } from "../permissions/permission-broker.ts";
import type { PersonaRepository } from "../personas/persona-repository.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import type { PushOptions } from "../app-options.ts";
import { ActionSigner } from "./action-signer.ts";
import { permissionActionRoute } from "./permission-action-route.ts";
import { PushDispatcher } from "./push-dispatcher.ts";
import { CompositeNotifier, type PushNotifier } from "./push-notifier.ts";
import { testPayload, type PushHandlersDeps } from "./push-handlers.ts";
import { WebSocketNotifier, type PushWire } from "./websocket-notifier.ts";

export type PushStackDeps = {
  push: PushOptions;
  bus: HubBus;
  permissions: PermissionBroker;
  presence: Presence;
  personas: PersonaRepository;
  sessionsRepo: SessionRepository;
  /** Cable a los WebSocket (lo construye la raíz: solo ella serializa sobres del transporte). */
  wire: PushWire;
};

/** Composición del push (0052): WebSocket siempre + extra (ntfy en producción, falso en tests). */
export function attachPushStack(d: PushStackDeps): { route: HttpRoute; push: PushHandlersDeps } {
  const signer = new ActionSigner(d.push.secret);
  const extras = d.push.notifier ? [d.push.notifier] : [];
  const ws = new WebSocketNotifier(d.presence, d.wire);
  const composite = new CompositeNotifier([ws, ...extras]);
  // La prueba ignora la presencia: al Android en primer plano también le llega (botón de Ajustes).
  const testFanout: PushNotifier = {
    send: (p) => Promise.all([ws.broadcast(p), ...extras.map((n) => n.send(p))]).then(() => {}),
    retract: () => Promise.resolve(),
  };
  new PushDispatcher({
    bus: d.bus,
    notifier: composite,
    signer,
    isAppInForeground: () => d.presence.hasForegroundClient(),
    personaName: (id) => d.personas.get(id)?.name ?? id,
    sessionPersona: (id) => d.sessionsRepo.get(id)?.personaId,
    sessionTitle: (id) => d.sessionsRepo.get(id)?.title ?? id,
    hubUrl: d.push.hubUrl,
    detail: d.push.detail,
  }).start();
  return {
    route: permissionActionRoute(d.permissions, signer),
    push: {
      detail: d.push.detail,
      transport: d.push.transport ?? (d.push.notifier ? "websocket+ntfy" : "websocket"),
      sendTest: () => testFanout.send(testPayload()),
    },
  };
}

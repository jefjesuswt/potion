import type { HubPayload } from "./protocol/index.ts";
import { EventBus } from "./shared/event-bus.ts";

/**
 * Eventos internos del hub. La API los reenvía tal cual a los clientes,
 * por eso reutilizan los tipos de payload del protocolo.
 */
export type HubEvents = {
  "session.event": HubPayload<"session.event">;
  "session.status": HubPayload<"session.status">;
  "permission.requested": HubPayload<"permission.requested">;
  "permission.resolved": HubPayload<"permission.resolved">;
  quota: HubPayload<"quota">;
  "board.changed": HubPayload<"board.changed">;
  notice: HubPayload<"notice">;
};

export type HubBus = EventBus<HubEvents>;
export const createHubBus = (): HubBus => new EventBus<HubEvents>();

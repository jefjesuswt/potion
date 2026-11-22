import type { HubBus, HubEvents } from "../hub-events.ts";
import { envelope } from "./envelope.ts";

const FORWARDED: (keyof HubEvents)[] = [
  "session.event",
  "session.status",
  "permission.requested",
  "permission.resolved",
  "quota",
  "board.changed",
  "notice",
];

/** Reenvía los eventos del bus a todos los clientes autenticados. */
export function broadcastBus(bus: HubBus, publish: (message: string) => void): () => void {
  const offs = FORWARDED.map((type) => bus.on(type, (payload) => publish(envelope(type, payload as never))));
  return () => offs.forEach((off) => off());
}

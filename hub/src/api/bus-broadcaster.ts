import type { HubBus, HubEvents } from "../hub-events.ts";
import type { HubMessageType } from "../protocol/index.ts";
import { envelope } from "./envelope.ts";

/** Solo los eventos del protocolo salen hacia la app; los de dominio se quedan dentro del hub. */
const FORWARDED: (keyof HubEvents & HubMessageType)[] = [
  "session.event",
  "session.status",
  "permission.requested",
  "permission.resolved",
  "quota",
  "board.changed",
  "debate.changed",
  "notice",
  "terminal.output",
  "terminal.exit",
  "command.changed",
  "routine.changed",
  "routine.deleted",
  "memory.proposal.changed",
  "plan.changed",
  "questions.changed",
  "nodes.changed",
  "browser.changed",
  "browser.frame",
  "artifact.changed",
  "personas.changed",
  "session.connectors",
  "session.crew",
];

/** Reenvía los eventos del bus a todos los clientes autenticados. */
export function broadcastBus(bus: HubBus, publish: (message: string) => void): () => void {
  const offs = FORWARDED.map((type) => bus.on(type, (payload) => publish(envelope(type, payload as never))));
  return () => offs.forEach((off) => off());
}

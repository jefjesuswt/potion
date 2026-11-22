import type { HubEnvelope, HubMessageType, HubPayload } from "../protocol/index.ts";

/** Serializa un mensaje hub → app. Único punto donde se arma el sobre. */
export function envelope<T extends HubMessageType>(type: T, payload: HubPayload<T>, now = Date.now()): string {
  const e: HubEnvelope<T> = { type, ts: now, payload };
  return JSON.stringify(e);
}

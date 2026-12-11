// Petición al hub para las pantallas (sin DOM: se inyecta en tests).
// main.tsx la conecta al HubClient real; sin token queda en null.
import type { ClientMessageType } from "../protocol/gen.ts";

export type HubRequest = <T = unknown>(type: ClientMessageType, payload?: unknown) => Promise<T>;

let request: HubRequest | null = null;

export function setHubRequest(fn: HubRequest | null): void {
  request = fn;
}

export function hubRequest<T = unknown>(type: ClientMessageType, payload: unknown = {}): Promise<T> {
  if (!request) return Promise.reject(new Error(`not connected to hub (${type})`));
  return request<T>(type, payload);
}

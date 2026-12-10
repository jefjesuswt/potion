// El HubClient vive en main.tsx; las pantallas lo cogen aquí.
import type { HubClient } from "../client/hub.ts";

let client: HubClient | null = null;

export function setHubClient(c: HubClient): void {
  client = c;
}

export function hubClient(): HubClient | null {
  return client;
}

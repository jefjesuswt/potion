import type { HubBus } from "../hub-events.ts";
import type { McpConnector } from "../protocol/index.ts";

/**
 * Los MCP de cada sesión, según los anunció su runtime en el último arranque (panel Agent → Connectors).
 * Viven en memoria: tras reiniciar el hub, una sesión vuelve a tenerlos en cuanto arranca otra vez.
 */
export class SessionConnectorRegistry {
  private readonly bySession = new Map<string, McpConnector[]>();

  constructor(private readonly bus: Pick<HubBus, "emit">) {}

  report(sessionId: string, connectors: McpConnector[]): void {
    this.bySession.set(sessionId, connectors);
    this.bus.emit("session.connectors", { sessionId, connectors });
  }

  get(sessionId: string): McpConnector[] {
    return this.bySession.get(sessionId) ?? [];
  }
}

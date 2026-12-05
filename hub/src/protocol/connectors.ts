import { z } from "zod";

/**
 * Un servidor MCP de la sesión, tal como lo anuncia el runtime al arrancar (system/init del Agent SDK).
 * `status`: "connected", "failed", "needs-auth", "pending"… (el texto del runtime, sin traducir).
 */
export const McpConnector = z.object({
  name: z.string(),
  status: z.string(),
  /** De dónde sale: "sdk" (los del hub), "plugin" o el ámbito de la configuración ("user", "project"…). */
  source: z.string().optional(),
});
export type McpConnector = z.infer<typeof McpConnector>;

export const SessionConnectors = z.object({ sessionId: z.string(), connectors: z.array(McpConnector) });
export type SessionConnectors = z.infer<typeof SessionConnectors>;

export const ConnectorMessages = {
  /** Los MCP que tenía la sesión en su último arranque; vacío si aún no arrancó o el runtime no los dice. */
  "session.connectors": z.object({ sessionId: z.string() }),
} as const;

export const ConnectorResponses = {
  "session.connectors": z.array(McpConnector),
} as const;

export const ConnectorEvents = {
  /** La sesión arrancó (o rearrancó) y su runtime anunció sus MCP. */
  "session.connectors": SessionConnectors,
} as const;

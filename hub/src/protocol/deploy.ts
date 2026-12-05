import { z } from "zod";

/** Autodespliegue (docs/decisions/0050-autodespliegue.md). */
export const NodeUpdateResult = z.object({
  nodeId: z.string(),
  name: z.string(),
  result: z.enum(["updated", "failed", "offline"]),
  commit: z.string().optional(),
  error: z.string().optional(),
});
export type NodeUpdateResult = z.infer<typeof NodeUpdateResult>;

export const DeployMessages = {
  /** Reinicia el hub en cuanto no haya turnos en marcha (whenIdle) o ya. Sale con 75 y systemd lo levanta. */
  "hub.restart": z.object({ whenIdle: z.boolean().default(true) }),
  /** Hub principal: cada nodo en línea baja el binario del principal, lo instala y se reinicia al quedar libre. */
  "nodes.update": z.object({}),
  /** Solo en un nodo (lo manda el principal): baja `GET /node/hub-binary`, comprueba el sha256 e instala. */
  "hub.selfUpdate": z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), commit: z.string() }),
} as const;

export const DeployResponses = {
  "hub.restart": z.object({ busySessions: z.number().int().nonnegative() }),
  "nodes.update": z.array(NodeUpdateResult),
  "hub.selfUpdate": z.object({ commit: z.string() }),
} as const;

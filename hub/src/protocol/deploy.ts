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

export const DeployRun = z.object({
  state: z.enum(["running", "done", "failed"]),
  step: z.string().optional(),
  commit: z.string().optional(),
  from: z.string().optional(),
  startedAt: z.number(),
  endedAt: z.number().optional(),
  error: z.string().optional(),
  nodes: z.array(z.object({ name: z.string(), result: z.string(), error: z.string().optional() })).optional(),
});

/** Ajustes → Hub → «Version» (docs/features/actualizar.md). */
export const DeployInfo = z.object({
  commit: z.string(),
  version: z.string(),
  available: z.boolean(),
  behind: z.number().int().nullable(),
  latest: z.string().nullable(),
  status: DeployRun.nullable(),
});
export type DeployInfo = z.infer<typeof DeployInfo>;

export const DeployMessages = {
  /** Versión en marcha, última comprobación y estado del último despliegue. */
  "deploy.status": z.object({}),
  /** Igual, tras `git fetch` del clon de despliegue. */
  "deploy.check": z.object({}),
  /** Lanza `scripts/deploy.ts` fuera del hub (`systemd-run --user`). */
  "deploy.start": z.object({ desktop: z.boolean().default(false) }),
  /** Reinicia el hub en cuanto no haya turnos en marcha (whenIdle) o ya. Sale con 75 y systemd lo levanta. */
  "hub.restart": z.object({ whenIdle: z.boolean().default(true) }),
  /** Hub principal: cada nodo en línea baja el binario del principal, lo instala y se reinicia al quedar libre. */
  "nodes.update": z.object({}),
  /** Solo en un nodo (lo manda el principal): baja `GET /node/hub-binary`, comprueba el sha256 e instala. */
  "hub.selfUpdate": z.object({ sha256: z.string().regex(/^[0-9a-f]{64}$/), commit: z.string() }),
} as const;

export const DeployResponses = {
  "deploy.status": DeployInfo,
  "deploy.check": DeployInfo,
  "deploy.start": z.object({ started: z.literal(true) }),
  "hub.restart": z.object({ busySessions: z.number().int().nonnegative() }),
  "nodes.update": z.array(NodeUpdateResult),
  "hub.selfUpdate": z.object({ commit: z.string() }),
} as const;

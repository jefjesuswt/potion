import { z } from "zod";

/** Estado y capacidades de un nodo emparejado con el hub principal (docs/decisions/0046). */
export const NodeSummary = z.object({
  id: z.string(),
  name: z.string(),
  online: z.boolean(),
  lastSeenAt: z.number().nullable(),
  version: z.string().optional(),
  /** Commit del hub del nodo (desde 0050). */
  commit: z.string().optional(),
  runtimes: z.array(z.string()),
});
export type NodeSummary = z.infer<typeof NodeSummary>;

/** Peticiones del cliente para gestionar nodos emparejados. */
export const NodeMessages = {
  /** Lista de nodos emparejados (el principal no sale: los clientes saben que es «esta máquina»). */
  "nodes.list": z.object({}),
  /** Genera un PIN temporal de 6 dígitos para emparejar una máquina como nodo. */
  "node.pair.create": z.object({}),
  /** Revoca el token del nodo y cierra su conexión. */
  "node.remove": z.object({ nodeId: z.string().min(1) }),
} as const;

export const NodeResponses = {
  "nodes.list": z.array(NodeSummary),
  "node.pair.create": z.object({ pin: z.string(), expiresAt: z.number() }),
  "node.remove": z.null(),
} as const;

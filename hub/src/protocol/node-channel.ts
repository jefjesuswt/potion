import { z } from "zod";
import { ErrorCode } from "./error-codes.ts";

/** Eventos del bus del nodo que se reenvían al principal por `/node`. */
export const NODE_BUS_EVENTS = [
  "session.event",
  "session.status",
  "permission.requested",
  "permission.resolved",
  "questions.changed",
] as const;

export const NodeBusEventType = z.enum(NODE_BUS_EVENTS);
export type NodeBusEventType = z.infer<typeof NodeBusEventType>;

/** Resultado de un `node.call`: o `error` o `result`. */
export const NodeResultError = z.object({
  replyTo: z.string().min(1),
  error: z.object({ code: ErrorCode, message: z.string() }),
});

export const NodeResultOk = z.object({
  replyTo: z.string().min(1),
  result: z.unknown(),
});

export const NodeResultPayload = z.union([NodeResultError, NodeResultOk]);
export type NodeResultPayload = z.infer<typeof NodeResultPayload>;

/** Frames que manda el nodo al principal por `/node` (no se exportan como ClientMessages). */
export const NodeToMainFrame = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("node.hello"),
    payload: z.object({
      token: z.string().min(1),
      name: z.string().min(1),
      version: z.string().optional(),
      commit: z.string().optional(),
      runtimes: z.array(z.string()),
    }),
  }),
  z.object({
    type: z.literal("node.ping"),
    payload: z.object({}).default({}),
  }),
  z.object({
    type: z.literal("node.result"),
    payload: NodeResultPayload,
  }),
  z.object({
    type: z.literal("node.bus"),
    payload: z.object({
      type: NodeBusEventType,
      payload: z.unknown(),
    }),
  }),
]);
export type NodeToMainFrame = z.infer<typeof NodeToMainFrame>;

/** Frames que manda el principal al nodo por `/node`. */
export const MainToNodeFrame = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("node.welcome"),
    payload: z.object({
      nodeId: z.string().min(1),
      hubVersion: z.string(),
    }),
  }),
  z.object({
    type: z.literal("node.pong"),
    payload: z.object({}).default({}),
  }),
  z.object({
    type: z.literal("node.call"),
    payload: z.object({
      id: z.string().min(1),
      type: z.string().min(1),
      payload: z.unknown().default({}),
    }),
  }),
]);
export type MainToNodeFrame = z.infer<typeof MainToNodeFrame>;

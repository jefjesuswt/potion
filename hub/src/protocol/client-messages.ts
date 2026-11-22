import { z } from "zod";

/** Mensajes app → hub. Cada uno va en un sobre `{ type, id, payload }` y se responde con `ack` o `error`. */
export const ClientMessages = {
  hello: z.object({ token: z.string().min(1), lastSeq: z.number().int().nonnegative().optional() }),
  "personas.list": z.object({}),
  "sessions.list": z.object({ personaId: z.string().optional() }),
  "session.start": z.object({
    personaId: z.string(),
    projectDir: z.string(),
    title: z.string().optional(),
    text: z.string().optional(),
  }),
  "session.send": z.object({
    sessionId: z.string(),
    text: z.string().min(1),
    /** steer: entra en el turno en curso (o abre uno si está libre). queue: espera al final del turno. */
    mode: z.enum(["steer", "queue"]).default("steer"),
  }),
  "session.interrupt": z.object({ sessionId: z.string(), text: z.string().optional() }),
  "session.stop": z.object({ sessionId: z.string() }),
  "session.history": z.object({
    sessionId: z.string(),
    afterSeq: z.number().int().nonnegative().optional(),
    limit: z.number().int().positive().max(1000).optional(),
  }),
  "permissions.list": z.object({}),
  "permission.respond": z.object({
    requestId: z.string(),
    decision: z.enum(["allow", "deny"]),
    message: z.string().optional(),
    remember: z.boolean().optional(),
  }),
} as const;

export type ClientMessageType = keyof typeof ClientMessages;
export type ClientPayload<T extends ClientMessageType> = z.infer<(typeof ClientMessages)[T]>;

export const ClientEnvelope = z.object({
  type: z.string(),
  id: z.string().min(1),
  payload: z.unknown().default({}),
});
export type ClientEnvelope = z.infer<typeof ClientEnvelope>;

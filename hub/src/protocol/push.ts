import { z } from "zod";

/** Aviso que el hub manda al teléfono (decisión 0052 §2). El transporte solo lo lleva. */
export const PushKind = z.enum(["permission", "question", "plan", "verdict", "error", "turn", "notice"]);
export type PushKind = z.infer<typeof PushKind>;

/** Botón de una notificación: una petición HTTP (la hace el teléfono) o abrir un enlace. */
export const PushAction = z.union([
  z.object({ kind: z.literal("http"), label: z.string(), url: z.string(), body: z.string(), clear: z.boolean() }),
  z.object({ kind: z.literal("view"), label: z.string(), url: z.string() }),
]);
export type PushAction = z.infer<typeof PushAction>;

/**
 * Sobre común a todos los transportes (0052 §2). La app Android lo interpreta y
 * publica la notificación local; ntfy lo adapta a su JSON (tags, click, sequence_id).
 * `tags` se conserva para el modo ntfy antiguo; la app usa `kind` + canales.
 */
export const PushPayload = z.object({
  v: z.literal(1),
  kind: PushKind,
  title: z.string().min(1),
  body: z.string(),
  /** Id estable para retirar el aviso (`push.cancel`): permiso, plan, pregunta o `turn:<sessionId>`. */
  tag: z.string().min(1),
  sessionId: z.string().optional(),
  cardId: z.string().optional(),
  /** 1 = mínima … 5 = máxima. */
  priority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  actions: z.array(PushAction).default([]),
  /** Iconos del modo ntfy; la app los ignora. */
  tags: z.array(z.string()).default([]),
});
export type PushPayload = z.infer<typeof PushPayload>;

/** Transportes futuros (opciones descartadas b/c/d): se definen en la 0.39.0 para no subir dos veces. */
export const PushTransportKind = z.enum(["fcm", "unifiedpush"]);
export type PushTransportKind = z.infer<typeof PushTransportKind>;

export const PushRegistration = z.object({
  transport: PushTransportKind,
  token: z.string().optional(),
  endpoint: z.string().optional(),
  p256dh: z.string().optional(),
  auth: z.string().optional(),
  deviceName: z.string().optional(),
});
export type PushRegistration = z.infer<typeof PushRegistration>;

/** Lo que devuelve `push.status`: sin endpoints ni secretos. */
export const PushStatus = z.object({
  transport: z.enum(["websocket", "ntfy", "websocket+ntfy", "none"]),
  detail: z.enum(["minimal", "full"]),
  connected: z.boolean(),
});
export type PushStatus = z.infer<typeof PushStatus>;

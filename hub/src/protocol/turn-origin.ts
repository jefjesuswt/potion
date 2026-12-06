import { z } from "zod";

/** Plataforma que declara la app en el `hello` (decisión 0051 §2). No es identidad autenticada. */
export const OriginClient = z.enum(["android", "desktop"]);
export type OriginClient = z.infer<typeof OriginClient>;

/**
 * Quién manda el turno. Lo calcula el borde (ws-server) desde la conexión y lo reenvía el
 * principal por el canal autenticado de nodos; el cliente nunca lo manda (el borde lo sobrescribe).
 */
export const TurnOrigin = z.object({ client: OriginClient, foreground: z.boolean() });
export type TurnOrigin = z.infer<typeof TurnOrigin>;

/**
 * Cómo llegó el texto del turno: teclado o dictado por voz (decisión 0051 §3).
 * La transcripción ocurre en el cliente; el hub solo marca el origen.
 */
export const TurnSource = z.enum(["typed", "voice"]);
export type TurnSource = z.infer<typeof TurnSource>;

const CLIENT_LABEL: Record<OriginClient, string> = { android: "Android", desktop: "Escritorio" };

/**
 * Línea de contexto que el hub dueño de la sesión antepone al turno que recibe el runtime.
 * Sin origin (cliente viejo o herramienta interna) no hay línea: no se inventa «desconocido».
 * Con `source: "voice"`, la línea lleva el sufijo `· dictado` (0051 §3, estado 14).
 */
export function contextLine(origin: TurnOrigin | undefined, source?: TurnSource): string | null {
  if (!origin) return null;
  const base = `[desde: ${CLIENT_LABEL[origin.client]}, ${origin.foreground ? "en primer plano" : "en segundo plano"}`;
  return source === "voice" ? `${base} · dictado]` : `${base}]`;
}

/** Texto que recibe el runtime: la línea más el texto original, o el texto tal cual sin origin. */
export function withContextLine(text: string, origin: TurnOrigin | undefined, source?: TurnSource): string {
  const line = contextLine(origin, source);
  return line ? `${line}\n${text}` : text;
}

/**
 * Quién escribió el mensaje, si no fuiste tú (docs/features/mensajes-del-sistema.md).
 * - `agent`: otra sesión (el coordinador a su worker, un agente a otro).
 * - `potion`: un aviso automático del hub; `topic` dice de qué.
 * Sin `from`, el mensaje es tuyo.
 */
export const PotionTopic = z.enum(["child_turn", "gate", "verdict", "answers", "review", "arena", "debate", "routine"]);
export type PotionTopic = z.infer<typeof PotionTopic>;
export const MessageFrom = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("agent"), sessionId: z.string(), personaId: z.string() }),
  z.object({ kind: z.literal("potion"), topic: PotionTopic }),
]);
export type MessageFrom = z.infer<typeof MessageFrom>;

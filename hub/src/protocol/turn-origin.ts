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

const CLIENT_LABEL: Record<OriginClient, string> = { android: "Android", desktop: "Escritorio" };

/**
 * Línea de contexto que el hub dueño de la sesión antepone al turno que recibe el runtime.
 * Sin origin (cliente viejo o herramienta interna) no hay línea: no se inventa «desconocido».
 */
export function contextLine(origin: TurnOrigin | undefined): string | null {
  if (!origin) return null;
  return `[desde: ${CLIENT_LABEL[origin.client]}, ${origin.foreground ? "en primer plano" : "en segundo plano"}]`;
}

/** Texto que recibe el runtime: la línea más el texto original, o el texto tal cual sin origin. */
export function withContextLine(text: string, origin: TurnOrigin | undefined): string {
  const line = contextLine(origin);
  return line ? `${line}\n${text}` : text;
}

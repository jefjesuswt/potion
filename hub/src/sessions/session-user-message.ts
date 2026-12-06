import type { AttachmentMeta, SessionEvent, TurnOrigin, TurnSource } from "../protocol/index.ts";
import type { StoredAttachment } from "../attachments/attachment-store.ts";

/**
 * Evento del mensaje del usuario: el texto original se guarda tal cual (la línea de
 * origen solo va al prompt del turno) y el `origin`/`source` quedan para historial y depuración.
 * Los adjuntos guardan sus metadatos (sin la ruta absoluta); la ruta solo la ve el agente.
 */
export function userMessage(text: string, mode: "steer" | "queue" | "interrupt", origin?: TurnOrigin, source?: TurnSource, attachments?: AttachmentMeta[]): SessionEvent {
  const base = { kind: "user_message" as const, text, mode };
  const withOrigin = origin ? { ...base, origin } : base;
  const withSource = source ? { ...withOrigin, source } : withOrigin;
  return attachments?.length ? { ...withSource, attachments } : withSource;
}

export function metas(files?: StoredAttachment[]): AttachmentMeta[] | undefined {
  if (!files?.length) return undefined;
  return files.map(({ path: _p, ...meta }) => meta);
}

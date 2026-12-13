import type { Actor, AttachmentMeta, MessageFrom, SessionEvent, SessionStarter, TurnOrigin, TurnSource } from "../protocol/index.ts";
import type { StoredAttachment } from "../attachments/attachment-store.ts";

/**
 * Evento del mensaje del usuario: el texto original se guarda tal cual (la línea de
 * origen solo va al prompt del turno) y el `origin`/`source` quedan para historial y depuración.
 * Los adjuntos guardan sus metadatos (sin la ruta absoluta); la ruta solo la ve el agente.
 * `from` marca los que no escribiste tú (otro agente o un aviso de Potion).
 */
export function userMessage(text: string, mode: "steer" | "queue" | "interrupt", origin?: TurnOrigin, source?: TurnSource, attachments?: AttachmentMeta[], from?: MessageFrom, command?: string): SessionEvent {
  const base = { kind: "user_message" as const, text, mode };
  const withOrigin = origin ? { ...base, origin } : base;
  const withSource = source ? { ...withOrigin, source } : withOrigin;
  const withFrom = from ? { ...withSource, from } : withSource;
  const withCommand = command ? { ...withFrom, command } : withFrom;
  return attachments?.length ? { ...withCommand, attachments } : withCommand;
}

/** Quién manda un mensaje según quién actúa: una sesión es un agente; tú, nada. */
export function fromActor(actor: Actor): MessageFrom | undefined {
  return actor.kind === "session" ? { kind: "agent", sessionId: actor.sessionId, personaId: actor.personaId } : undefined;
}

/** El primer mensaje de una sesión: lo lanzó Potion (revisión, arena…), otro agente o tú. */
export function fromStarter(startedBy: SessionStarter | undefined, actor: Actor): MessageFrom | undefined {
  if (startedBy && startedBy !== "you" && startedBy !== "agent") return { kind: "potion", topic: startedBy };
  return fromActor(actor);
}

export function metas(files?: StoredAttachment[]): AttachmentMeta[] | undefined {
  if (!files?.length) return undefined;
  return files.map(({ path: _p, ...meta }) => meta);
}

import type { AttachmentStore, StoredAttachment } from "../attachments/attachment-store.ts";
import type { SessionStatus } from "./session-status.ts";

export type AttachmentIntakeDeps = { attachments: AttachmentStore; status: SessionStatus };

/** Valida el draft antes de insertar la sesión (ids y límites por mensaje). */
export function peekStartAttachments(d: Pick<AttachmentIntakeDeps, "attachments">, draftId?: string, ids?: string[]): void {
  if (draftId) d.attachments.peekDraft(draftId, ids ?? []);
}

/** Mueve los archivos del draft al cwd real; si falla, la sesión queda en error. */
export function claimStartAttachments(d: AttachmentIntakeDeps, recordId: string, projectDir: string, draftId?: string, ids?: string[]): StoredAttachment[] | undefined {
  if (!draftId) return undefined;
  try {
    return d.attachments.claimDraft(draftId, ids ?? [], projectDir, recordId);
  } catch (err) {
    d.status.signal(recordId, "failed", `attachments: ${(err as Error).message}`);
    throw err;
  }
}

/** Resuelve ids ya subidos a una sesión existente (undefined si no hay). */
export function resolveSendAttachments(attachments: AttachmentStore, sessionId: string, ids?: string[]): StoredAttachment[] | undefined {
  return ids?.length ? attachments.resolveForSession(sessionId, ids) : undefined;
}

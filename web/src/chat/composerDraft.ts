// Borrador del compositor por chat (pie-del-compositor.md «Borrador»): el
// texto y los adjuntos sin enviar se guardan en el dispositivo (localStorage)
// con la clave de la sesión. Los adjuntos ya están subidos al hub (POST
// /attachments con sessionId), así que basta su referencia: id, nombre,
// tamaño y tipo. Un adjunto que no se puede leer se cuenta, no se calla.
import type { AttachmentKind } from "./chatModel.ts";
import type { PendingFile } from "./Composer.tsx";

export interface ComposerDraft {
  text: string;
  files: PendingFile[];
}

export interface LoadedDraft {
  draft: ComposerDraft;
  /** Adjuntos guardados que no se pudieron restaurar. */
  lost: number;
}

type DraftStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIX = "potion_draft_";
const KINDS: readonly AttachmentKind[] = ["image", "pdf", "text"];
const EMPTY: ComposerDraft = { text: "", files: [] };

export function draftKey(sessionId: string): string {
  return PREFIX + sessionId;
}

function defaultStore(): DraftStore | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function asFile(v: unknown): PendingFile | null {
  if (!v || typeof v !== "object") return null;
  const f = v as Record<string, unknown>;
  if (typeof f.id !== "string" || !f.id || typeof f.name !== "string" || typeof f.size !== "number") return null;
  if (!KINDS.includes(f.kind as AttachmentKind)) return null;
  return { id: f.id, name: f.name, size: f.size, kind: f.kind as AttachmentKind };
}

/** Lee el borrador de un chat. Lo ilegible cuenta como adjunto perdido. */
export function loadDraft(sessionId: string, store: DraftStore | null = defaultStore()): LoadedDraft {
  let raw: string | null = null;
  try {
    raw = store?.getItem(draftKey(sessionId)) ?? null;
  } catch {
    return { draft: EMPTY, lost: 0 };
  }
  if (!raw) return { draft: EMPTY, lost: 0 };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { draft: EMPTY, lost: 0 };
  }
  const d = (data ?? {}) as { text?: unknown; files?: unknown };
  const text = typeof d.text === "string" ? d.text : "";
  const stored = Array.isArray(d.files) ? d.files : [];
  const files = stored.map(asFile).filter((f): f is PendingFile => f !== null);
  return { draft: { text, files }, lost: stored.length - files.length };
}

/** Guarda (o borra, si está vacío) el borrador. `false` si el dispositivo no deja. */
export function saveDraft(sessionId: string, draft: ComposerDraft, store: DraftStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    if (draft.text === "" && draft.files.length === 0) store.removeItem(draftKey(sessionId));
    else store.setItem(draftKey(sessionId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Aviso del compositor cuando un adjunto guardado no vuelve. */
export function lostNotice(lost: number): string {
  return lost === 1 ? "1 attachment couldn't be restored" : `${lost} attachments couldn't be restored`;
}

export const DRAFT_NOT_SAVED = "Draft couldn't be saved on this device";

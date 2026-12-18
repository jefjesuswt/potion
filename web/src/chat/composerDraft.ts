// Borrador del compositor por chat (pie-del-compositor.md «Borrador»): el
// texto y los adjuntos sin enviar se guardan en el dispositivo (localStorage)
// con la clave del chat (id de sesión, o `new-<persona>` en un chat nuevo).
// Los adjuntos ya están subidos al hub (POST /attachments con sessionId), así
// que basta su referencia: id, nombre, tamaño y tipo.
//
// El store (zustand) es la única fuente del borrador mientras la app vive: una
// subida que termina con el compositor desmontado, o montado otra vez, llega
// igual al chat que la pidió. Un adjunto que no se puede leer se avisa.
import { create } from "zustand";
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

export interface DraftNotice {
  testid: string;
  text: string;
}

/** Estado vivo de un chat: el borrador, subidas en curso y el aviso. */
export interface LiveDraft extends ComposerDraft {
  uploading: number;
  notice: DraftNotice | null;
}

type DraftStore = Pick<Storage, "getItem" | "setItem" | "removeItem"> & Partial<Pick<Storage, "key" | "length">>;

const PREFIX = "potion_draft_";
const KINDS: readonly AttachmentKind[] = ["image", "pdf", "text"];
const EMPTY: ComposerDraft = { text: "", files: [] };
/** Un borrador sin tocar en 30 días (p. ej. de una sesión borrada) se olvida. */
const MAX_AGE_MS = 30 * 24 * 60 * 60_000;

export const DRAFT_NOT_SAVED = "Draft couldn't be saved on this device";

export function draftKey(chat: string): string {
  return PREFIX + chat;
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
export function loadDraft(chat: string, store: DraftStore | null = defaultStore()): LoadedDraft {
  let raw: string | null = null;
  try {
    raw = store?.getItem(draftKey(chat)) ?? null;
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

/** Borra los borradores de otros chats que llevan más de 30 días sin tocar. */
export function pruneDrafts(store: DraftStore, now: number): void {
  if (typeof store.key !== "function" || typeof store.length !== "number") return;
  const old: string[] = [];
  for (let n = 0; n < store.length; n++) {
    const k = store.key(n);
    if (!k?.startsWith(PREFIX)) continue;
    try {
      const at = (JSON.parse(store.getItem(k) ?? "{}") as { savedAt?: unknown }).savedAt;
      if (typeof at !== "number" || now - at > MAX_AGE_MS) old.push(k);
    } catch {
      old.push(k);
    }
  }
  for (const k of old) store.removeItem(k);
}

/** Guarda (o borra, si está vacío) el borrador. `false` si el dispositivo no deja. */
export function saveDraft(
  chat: string,
  draft: ComposerDraft,
  store: DraftStore | null = defaultStore(),
  now: number = Date.now(),
): boolean {
  if (!store) return false;
  try {
    if (draft.text === "" && draft.files.length === 0) {
      store.removeItem(draftKey(chat));
      return true;
    }
    store.setItem(draftKey(chat), JSON.stringify({ text: draft.text, files: draft.files, savedAt: now }));
  } catch {
    return false;
  }
  try {
    pruneDrafts(store, now);
  } catch {
    /* limpiar es lo de menos */
  }
  return true;
}

/** Aviso del compositor cuando un adjunto guardado no vuelve. */
export function lostNotice(lost: number): string {
  return lost === 1 ? "1 attachment couldn't be restored" : `${lost} attachments couldn't be restored`;
}

function fromStorage(chat: string): LiveDraft {
  const { draft, lost } = loadDraft(chat);
  return {
    ...draft,
    uploading: 0,
    notice: lost ? { testid: "draft_attachment_lost", text: lostNotice(lost) } : null,
  };
}

export const useDrafts = create<{ by: Record<string, LiveDraft> }>(() => ({ by: {} }));

/** Borrador vivo de un chat (del store o, la primera vez, del dispositivo). Sin efectos. */
export function readDraft(chat: string): LiveDraft {
  return useDrafts.getState().by[chat] ?? fromStorage(chat);
}

/** Cambia el borrador de un chat y, si cambió el texto o los adjuntos, lo guarda. */
export function updateDraft(chat: string, change: (cur: LiveDraft) => Partial<LiveDraft>): void {
  const cur = readDraft(chat);
  const patch = change(cur);
  let next: LiveDraft = { ...cur, ...patch };
  if ("text" in patch || "files" in patch) {
    const saved = saveDraft(chat, next);
    if (!saved && !next.notice) next = { ...next, notice: { testid: "draft_not_saved", text: DRAFT_NOT_SAVED } };
    if (saved && next.notice?.testid === "draft_not_saved") next = { ...next, notice: null };
  }
  useDrafts.setState((s) => ({ by: { ...s.by, [chat]: next } }));
}

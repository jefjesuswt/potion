import { extname, join } from "node:path";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { AttachmentMeta } from "../protocol/attachments.ts";
import { DomainError } from "../shared/domain-error.ts";
import type { SessionRepository } from "../store/session-repository.ts";
import { ensureGitExclude } from "./attachment-git.ts";
import { assertUuid, checkMessageLimits, checkTotalSize, classify, type UploadFile } from "./attachment-validation.ts";

export type StoredAttachment = AttachmentMeta & { path: string };

export type AttachmentStoreDeps = {
  /** POTION_HOME (contiene `attachments/drafts` para chats nuevos). */
  home: string;
  sessions: Pick<SessionRepository, "get">;
  now?: () => number;
};

const DRAFT_TTL_MS = 24 * 60 * 60_000;

/**
 * Adjuntos del compositor (0051 §4): subida, almacenamiento bajo el cwd real de la sesión
 * (`record.projectDir`) y resolución de ids en `session.start`/`session.send`.
 *
 * Los drafts viven siempre en `<home>/attachments/drafts/<draftId>/`: así un draft no se pierde
 * si el usuario cambia de carpeta antes de crear la sesión (hueco 3 del PASS de Gum en f958fcf5).
 * Al arrancar la sesión los archivos se mueven a su cwd real.
 */
export class AttachmentStore {
  private readonly now: () => number;

  constructor(private readonly d: AttachmentStoreDeps) {
    this.now = d.now ?? Date.now;
  }

  draftsRoot(): string {
    return join(this.d.home, "attachments", "drafts");
  }

  sessionDir(sessionId: string, projectDir: string): string {
    return join(projectDir, ".potion", "attachments", sessionId);
  }

  /** Limpieza de drafts sin usar (24 h): al arrancar el hub y al subir otro draft. */
  pruneDrafts(now = this.now()): number {
    const root = this.draftsRoot();
    if (!existsSync(root)) return 0;
    let removed = 0;
    for (const entry of readdirSync(root)) {
      const dir = join(root, entry);
      try {
        const st = statSync(dir);
        if (!st.isDirectory()) continue;
        if (now - st.mtimeMs > DRAFT_TTL_MS) {
          rmSync(dir, { recursive: true, force: true });
          removed++;
        }
      } catch {
        continue;
      }
    }
    return removed;
  }

  /** Guarda un archivo subido con `draftId` (chat nuevo). */
  saveDraft(draftId: string, file: UploadFile): AttachmentMeta {
    assertUuid(draftId, "draftId");
    this.pruneDrafts();
    return this.writeFile(join(this.draftsRoot(), draftId), file, { draftId });
  }

  /** Guarda un archivo subido con `sessionId` (sesión existente en este hub). */
  saveForSession(sessionId: string, file: UploadFile): AttachmentMeta {
    const record = this.d.sessions.get(sessionId);
    if (!record) throw new DomainError("not_found", `Session "${sessionId}" not found.`);
    if (record.nodeId) throw new DomainError("invalid", "Attachments aren't available on remote nodes.");
    const meta = this.writeFile(this.sessionDir(sessionId, record.projectDir), file, { sessionId });
    ensureGitExclude(record.projectDir);
    return meta;
  }

  /** Resuelve ids ya subidos a una sesión existente, con los límites por mensaje. */
  resolveForSession(sessionId: string, ids: string[]): StoredAttachment[] {
    const record = this.d.sessions.get(sessionId);
    if (!record) throw new DomainError("not_found", `Session "${sessionId}" not found.`);
    if (record.nodeId) throw new DomainError("invalid", "Attachments aren't available on remote nodes.");
    if (!ids.length) return [];
    checkMessageLimits(ids);
    const out = ids.map((id) => this.readStored(this.sessionDir(sessionId, record.projectDir), id));
    checkTotalSize(out);
    return out;
  }

  /** Ruta de un adjunto ya subido a una sesión (para verlo en la app: miniatura y visor). */
  fileForSession(sessionId: string, id: string): string {
    const record = this.d.sessions.get(sessionId);
    if (!record || record.nodeId) throw new DomainError("not_found", `Session "${sessionId}" not found.`);
    try {
      return this.readStored(this.sessionDir(sessionId, record.projectDir), id).path;
    } catch {
      throw new DomainError("not_found", `Unknown attachment "${id}".`);
    }
  }

  /** Valida un draft sin mover nada (para validar antes de insertar la sesión). */
  peekDraft(draftId: string, ids: string[]): AttachmentMeta[] {
    assertUuid(draftId, "draftId");
    if (!ids.length) return [];
    checkMessageLimits(ids);
    const out = ids.map((id) => this.readStored(join(this.draftsRoot(), draftId), id));
    checkTotalSize(out);
    return out.map(({ path: _p, ...meta }) => meta);
  }

  /** Mueve los archivos del draft al cwd real de la sesión antes de lanzar el runtime. */
  claimDraft(draftId: string, ids: string[], projectDir: string, sessionId: string): StoredAttachment[] {
    assertUuid(draftId, "draftId");
    const record = this.d.sessions.get(sessionId);
    if (!record) throw new DomainError("not_found", `Session "${sessionId}" not found.`);
    if (record.nodeId) throw new DomainError("invalid", "Attachments aren't available on remote nodes.");
    if (!ids.length) return [];
    checkMessageLimits(ids);
    const from = join(this.draftsRoot(), draftId);
    const to = this.sessionDir(sessionId, projectDir);
    mkdirSync(to, { recursive: true });
    const out: StoredAttachment[] = [];
    for (const id of ids) {
      assertUuid(id, "attachment");
      const srcMeta = this.readStored(from, id);
      const ext = extname(srcMeta.path);
      try {
        writeFileSync(join(to, `${id}${ext}`), readFileSync(srcMeta.path), { flag: "wx" });
        writeFileSync(join(to, `${id}.json`), readFileSync(join(from, `${id}.json`)), { flag: "wx" });
      } catch (err) {
        throw new DomainError("invalid", `Attachment "${id}" is already used or can't be moved: ${(err as Error).message}`);
      }
      rmSync(srcMeta.path, { force: true });
      rmSync(join(from, `${id}.json`), { force: true });
      out.push({ ...srcMeta, path: join(to, `${id}${ext}`) });
    }
    try {
      if (existsSync(from) && readdirSync(from).length === 0) rmSync(from, { recursive: true, force: true });
    } catch {
      // El draft se limpia solo a las 24 h si queda algo.
    }
    ensureGitExclude(projectDir);
    checkTotalSize(out);
    return out;
  }

  private writeFile(dir: string, file: UploadFile, scope: { draftId?: string; sessionId?: string }): AttachmentMeta {
    const { kind, name, mime } = classify(file);
    mkdirSync(dir, { recursive: true });
    const id = randomUUID();
    const ext = extname(name);
    try {
      writeFileSync(join(dir, `${id}${ext}`), file.bytes, { flag: "wx" });
    } catch {
      throw new DomainError("invalid", `Attachment "${name}" can't be saved: already exists.`);
    }
    const meta: AttachmentMeta = { id, name, mime, size: file.size, kind };
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ ...meta, ...scope, createdAt: this.now() }, null, 2) + "\n", { flag: "wx" });
    return meta;
  }

  private readStored(dir: string, id: string): StoredAttachment {
    assertUuid(id, "attachment");
    let meta: AttachmentMeta;
    try {
      meta = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8")) as AttachmentMeta;
    } catch {
      throw new DomainError("invalid", `Unknown attachment "${id}".`);
    }
    const path = join(dir, `${id}${extname(meta.name)}`);
    if (!existsSync(path) || meta.id !== id) throw new DomainError("invalid", `Unknown attachment "${id}".`);
    return { ...meta, id, path };
  }
}

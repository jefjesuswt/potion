import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { LooseHistory, LooseHistoryMessage, LooseSession } from "../protocol/index.ts";
import { sliceMessages, toMillis, type LooseHistoryOptions, type LooseListOptions, type LooseSource } from "./loose-source.ts";

export const DEFAULT_AGY_DB_PATH = join(homedir(), ".gemini", "antigravity-cli", "conversation_summaries.db");

type SummaryRow = {
  conversation_id: string;
  title: string | null;
  preview: string | null;
  step_count: number | null;
  last_modified_time: number | string | null;
  workspace_uris: string | null;
  not_fully_idle: number | boolean | null;
};

const SELECT_COLS =
  "conversation_id, title, preview, step_count, last_modified_time, workspace_uris, not_fully_idle";

/**
 * Lee en solo lectura (`readonly: true`) el índice de conversaciones de Antigravity (agy).
 * Nunca escribe en `~/.gemini`; en v1 el historial devuelve solo la vista previa (`partial: true`).
 */
export class AgyLooseSource implements LooseSource {
  readonly runtime = "agy" as const;
  readonly canFork = false;

  constructor(private readonly dbPath: string = DEFAULT_AGY_DB_PATH) {}

  async searched(): Promise<string[]> {
    return [this.dbPath];
  }

  async list(opts?: LooseListOptions): Promise<LooseSession[]> {
    const rows = this.queryRows((db) =>
      db.query(`SELECT ${SELECT_COLS} FROM conversation_summaries`).all() as SummaryRow[],
    );
    const sessions = rows.map(toLooseSession).sort((a, b) => b.updatedAt - a.updatedAt);
    return opts?.limit !== undefined ? sessions.slice(0, opts.limit) : sessions;
  }

  async get(id: string): Promise<LooseSession | null> {
    const row = this.querySingle(id);
    return row ? toLooseSession(row) : null;
  }

  async history(id: string, opts?: LooseHistoryOptions): Promise<LooseHistory | null> {
    const row = this.querySingle(id);
    if (!row) return null;
    const text = row.preview?.trim() || row.title?.trim() || "";
    const at = toMillis(row.last_modified_time);
    const all: LooseHistoryMessage[] = text ? [{ role: "user", text, ...(at !== undefined ? { at } : {}) }] : [];
    return { messages: sliceMessages(all, opts), partial: true };
  }

  private querySingle(id: string): SummaryRow | null {
    return this.queryRows((db) => {
      const row = db
        .query(`SELECT ${SELECT_COLS} FROM conversation_summaries WHERE conversation_id = ?`)
        .get(id) as SummaryRow | null;
      return row ? [row] : [];
    })[0] ?? null;
  }

  private queryRows<T>(run: (db: Database) => T[]): T[] {
    if (!existsSync(this.dbPath)) return [];
    let db: Database | null = null;
    try {
      db = new Database(this.dbPath, { readonly: true });
      return run(db);
    } catch {
      return [];
    } finally {
      db?.close();
    }
  }
}

function toLooseSession(row: SummaryRow): LooseSession {
  const title = row.title?.trim() || row.preview?.trim() || row.conversation_id;
  return {
    runtime: "agy",
    id: row.conversation_id,
    title,
    projectDir: parseWorkspaceUri(row.workspace_uris),
    updatedAt: toMillis(row.last_modified_time) ?? 0,
    canFork: false,
    inUse: Boolean(row.not_fully_idle),
  };
}

/** Extrae la primera carpeta local de `workspace_uris` (JSON array, lista separada o URI `file://`). */
export function parseWorkspaceUri(raw: string | null | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let first = trimmed;
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr) && typeof arr[0] === "string") first = arr[0].trim();
    } catch {
      // sigue con la cadena original
    }
  } else {
    first = trimmed.split(/[\r\n,]/).map((s) => s.trim()).find(Boolean) ?? "";
  }
  if (!first) return "";
  if (first.startsWith("file://")) {
    const rest = decodeURIComponent(first.slice("file://".length));
    // En Windows `file:///C:/foo` trae una barra inicial delante de la letra de unidad.
    return /^\/[A-Za-z]:\//.test(rest) ? rest.slice(1) : rest;
  }
  return first;
}

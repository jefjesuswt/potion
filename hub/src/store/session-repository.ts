import type { Database } from "bun:sqlite";
import type { SessionState, SessionSummary } from "../protocol/index.ts";

export type SessionRecord = SessionSummary & { runtimeSessionId: string | null };

type Row = {
  id: string;
  persona_id: string;
  project_dir: string;
  title: string;
  state: SessionState;
  runtime_session_id: string | null;
  parent_session_id: string | null;
  created_at: number;
  updated_at: number;
};

/** Persistencia de los metadatos de sesión. El transcript vive en el runtime (jsonl de Claude Code). */
export class SessionRepository {
  constructor(private readonly db: Database) {}

  insert(s: SessionRecord): void {
    this.db
      .query(
        `INSERT INTO sessions (id, persona_id, project_dir, title, state, runtime_session_id, parent_session_id, created_at, updated_at)
         VALUES ($id, $personaId, $projectDir, $title, $state, $runtimeSessionId, $parentSessionId, $createdAt, $updatedAt)`,
      )
      .run({ ...s });
  }

  get(id: string): SessionRecord | null {
    const row = this.db.query("SELECT * FROM sessions WHERE id = $id").get({ id }) as Row | null;
    return row ? toRecord(row) : null;
  }

  list(personaId?: string): SessionRecord[] {
    const rows = personaId
      ? this.db.query("SELECT * FROM sessions WHERE persona_id = $personaId ORDER BY updated_at DESC").all({ personaId })
      : this.db.query("SELECT * FROM sessions ORDER BY updated_at DESC").all();
    return (rows as Row[]).map(toRecord);
  }

  updateState(id: string, state: SessionState, now: number): void {
    this.db.query("UPDATE sessions SET state = $state, updated_at = $now WHERE id = $id").run({ id, state, now });
  }

  setRuntimeSessionId(id: string, runtimeSessionId: string): void {
    this.db
      .query("UPDATE sessions SET runtime_session_id = $runtimeSessionId WHERE id = $id")
      .run({ id, runtimeSessionId });
  }

  /** Al arrancar el hub: las sesiones que quedaron vivas ya no tienen proceso. */
  markOrphansStopped(now: number): number {
    return this.db
      .query("UPDATE sessions SET state = 'stopped', updated_at = $now WHERE state NOT IN ('stopped', 'error')")
      .run({ now }).changes;
  }
}

function toRecord(r: Row): SessionRecord {
  return {
    id: r.id,
    personaId: r.persona_id,
    projectDir: r.project_dir,
    title: r.title,
    state: r.state,
    runtimeSessionId: r.runtime_session_id,
    parentSessionId: r.parent_session_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

import type { Database } from "bun:sqlite";
import { isLoosePersonaId, looseRuntimeOf } from "../personas/loose-personas.ts";
import type { EffortLevel, PermissionMode, SessionKind, SessionSettings, SessionStarter, SessionState, SessionSummary } from "../protocol/index.ts";

export type SessionRecord = SessionSummary & { runtimeSessionId: string | null };

type Row = {
  id: string;
  persona_id: string;
  kind: SessionKind | null;
  runtime: string | null;
  node_id: string | null;
  project_dir: string;
  environment: string | null;
  started_by: SessionStarter;
  title: string;
  state: SessionState;
  runtime_session_id: string | null;
  parent_session_id: string | null;
  model: string | null;
  effort: EffortLevel | null;
  permission_mode: PermissionMode | null;
  stop_reason: string | null;
  stopped_at: number | null;
  created_at: number;
  updated_at: number;
};

/** Persistencia de los metadatos de sesión. El transcript vive en el runtime (jsonl de Claude Code). */
export class SessionRepository {
  constructor(private readonly db: Database) {}

  /** [autoTitle]: el título es provisional (del primer mensaje) y se puede cambiar por uno generado. */
  insert(s: SessionRecord, autoTitle = false): void {
    const kind: SessionKind = s.kind ?? (isLoosePersonaId(s.personaId) ? "loose" : "persona");
    const runtime = s.runtime ?? looseRuntimeOf(s.personaId) ?? null;
    this.db
      .query(
        `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto)
         VALUES ($id, $personaId, $kind, $runtime, $nodeId, $projectDir, $environment, $startedBy, $title, $state, $runtimeSessionId, $parentSessionId, $model, $effort, $permissionMode, $createdAt, $updatedAt, $titleAuto)`,
      )
      .run({
        id: s.id,
        personaId: s.personaId,
        kind,
        runtime,
        nodeId: s.nodeId ?? null,
        projectDir: s.projectDir,
        environment: s.environment === undefined ? null : (s.environment ?? ""),
        startedBy: s.startedBy ?? (s.parentSessionId ? "agent" : "you"),
        title: s.title,
        state: s.state,
        runtimeSessionId: s.runtimeSessionId,
        parentSessionId: s.parentSessionId,
        model: s.model,
        effort: s.effort,
        permissionMode: s.permissionMode,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
        titleAuto: autoTitle ? 1 : 0,
      });
  }

  /** Reclama el título provisional para generarlo: true solo la primera vez (luego queda fijo). */
  claimAutoTitle(id: string): boolean {
    return this.db.query("UPDATE sessions SET title_auto = 0 WHERE id = $id AND title_auto = 1").run({ id }).changes > 0;
  }

  setTitle(id: string, title: string): void {
    this.db.query("UPDATE sessions SET title = $title WHERE id = $id").run({ id, title });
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

  /** Estado nuevo. `stopReason` solo aplica a `stopped`/`error`; en los demás se limpia. */
  updateState(id: string, state: SessionState, now: number, stopReason?: string | null): void {
    const ended = state === "stopped" || state === "error";
    this.db
      .query(
        `UPDATE sessions SET state = $state, updated_at = $now,
           stop_reason = CASE WHEN $ended THEN $stopReason ELSE NULL END,
           stopped_at = CASE WHEN $ended THEN $now ELSE NULL END
         WHERE id = $id`,
      )
      .run({ id, state, now, ended: ended ? 1 : 0, stopReason: ended ? (stopReason ?? state) : null });
  }

  setRuntimeSessionId(id: string, runtimeSessionId: string): void {
    this.db
      .query("UPDATE sessions SET runtime_session_id = $runtimeSessionId WHERE id = $id")
      .run({ id, runtimeSessionId });
  }

  updateSettings(id: string, settings: SessionSettings, now: number): void {
    this.db
      .query("UPDATE sessions SET model = $model, effort = $effort, permission_mode = $permissionMode, updated_at = $now WHERE id = $id")
      .run({ id, ...settings, now });
  }

  /**
   * Al arrancar el hub: las sesiones de antes de la migración no tienen ajustes guardados.
   * Se rellenan con los de su persona (o con los de reserva si la persona ya no existe).
   */
  backfillSettings(defaultsFor: (personaId: string) => SessionSettings): number {
    const rows = this.db.query("SELECT id, persona_id FROM sessions WHERE model IS NULL").all() as { id: string; persona_id: string }[];
    for (const r of rows) {
      const d = defaultsFor(r.persona_id);
      this.db.query("UPDATE sessions SET model = $model, effort = $effort, permission_mode = $permissionMode WHERE id = $id").run({ id: r.id, ...d });
    }
    return rows.length;
  }

  /** Al arrancar el hub: sesiones anteriores a la migración sin runtime guardado heredan el de su persona. */
  backfillRuntime(runtimeFor: (personaId: string) => string): number {
    const rows = this.db.query("SELECT id, persona_id FROM sessions WHERE runtime IS NULL").all() as { id: string; persona_id: string }[];
    for (const r of rows) {
      this.db.query("UPDATE sessions SET runtime = $runtime WHERE id = $id").run({ id: r.id, runtime: runtimeFor(r.persona_id) });
    }
    return rows.length;
  }

  /**
   * Al arrancar el hub: sesiones anteriores a la columna `environment`. Se calcula con [of]; si la carpeta era un
   * worktree que ya no existe, hereda el environment de la sesión que la lanzó (por eso van de la más antigua a la más nueva).
   */
  backfillEnvironment(of: (projectDir: string) => string | null, isWorktree: (projectDir: string) => boolean): number {
    const rows = this.db
      .query("SELECT id, project_dir, parent_session_id FROM sessions WHERE environment IS NULL ORDER BY created_at")
      .all() as { id: string; project_dir: string; parent_session_id: string | null }[];
    const set = this.db.query("UPDATE sessions SET environment = $env WHERE id = $id");
    const known = new Map<string, string>();
    for (const r of rows) {
      const parent = r.parent_session_id
        ? (known.get(r.parent_session_id) ??
          (this.db.query("SELECT environment FROM sessions WHERE id = $id").get({ id: r.parent_session_id }) as { environment: string | null } | null)?.environment)
        : undefined;
      const env = isWorktree(r.project_dir) && parent != null ? parent : (of(r.project_dir) ?? "");
      known.set(r.id, env);
      set.run({ id: r.id, env });
    }
    return rows.length;
  }

  /** Al arrancar el hub: las sesiones locales que quedaron vivas ya no tienen proceso. Los espejos de nodos no se tocan. */
  markOrphansStopped(now: number): number {
    return this.db
      .query(
        `UPDATE sessions SET state = 'stopped', updated_at = $now, stop_reason = 'hub restart',
           stopped_at = COALESCE(stopped_at, $now)
         WHERE node_id IS NULL AND state NOT IN ('stopped', 'error')`,
      )
      .run({ now }).changes;
  }
}

function toRecord(r: Row): SessionRecord {
  const kind: SessionKind = r.kind ?? (isLoosePersonaId(r.persona_id) ? "loose" : "persona");
  const runtime = r.runtime ?? looseRuntimeOf(r.persona_id);
  return {
    id: r.id,
    personaId: r.persona_id,
    kind,
    ...(runtime ? { runtime } : {}),
    ...(r.node_id ? { nodeId: r.node_id } : {}),
    projectDir: r.project_dir,
    // '' = sin carpeta; NULL (antes del backfill) = su carpeta.
    environment: r.environment === "" ? null : (r.environment ?? r.project_dir),
    title: r.title,
    state: r.state,
    runtimeSessionId: r.runtime_session_id,
    parentSessionId: r.parent_session_id,
    startedBy: r.started_by,
    model: r.model ?? "",
    effort: r.effort,
    permissionMode: r.permission_mode ?? "default",
    ...(r.stop_reason ? { stopReason: r.stop_reason } : {}),
    ...(r.stopped_at != null ? { stoppedAt: r.stopped_at } : {}),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

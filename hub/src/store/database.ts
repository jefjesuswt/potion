import { Database } from "bun:sqlite";

/** Migraciones en orden. Solo se añaden al final; nunca se editan las existentes. */
export const MIGRATIONS: string[] = [
  `CREATE TABLE sessions (
     id TEXT PRIMARY KEY,
     persona_id TEXT NOT NULL,
     project_dir TEXT NOT NULL,
     title TEXT NOT NULL,
     state TEXT NOT NULL,
     runtime_session_id TEXT,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX sessions_persona ON sessions(persona_id);

   CREATE TABLE events (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     session_id TEXT NOT NULL,
     ts INTEGER NOT NULL,
     event TEXT NOT NULL
   );
   CREATE INDEX events_session ON events(session_id, seq);

   CREATE TABLE permissions (
     request_id TEXT PRIMARY KEY,
     session_id TEXT NOT NULL,
     request TEXT NOT NULL,
     status TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     resolved_at INTEGER
   );`,
  `CREATE TABLE cards (
     id TEXT PRIMARY KEY,
     project_dir TEXT NOT NULL,
     status TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX cards_project ON cards(project_dir, updated_at);`,
  `ALTER TABLE sessions ADD COLUMN parent_session_id TEXT;
   CREATE INDEX sessions_parent ON sessions(parent_session_id);`,
  // Ajustes de la sesión (antes eran siempre los de la persona). Las filas antiguas se rellenan al leerlas.
  `ALTER TABLE sessions ADD COLUMN model TEXT;
   ALTER TABLE sessions ADD COLUMN effort TEXT;
   ALTER TABLE sessions ADD COLUMN permission_mode TEXT;`,
  `CREATE TABLE debates (
     id TEXT PRIMARY KEY,
     status TEXT NOT NULL,
     data TEXT NOT NULL,
     seen TEXT NOT NULL,
     project_dir TEXT,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX debates_updated ON debates(updated_at DESC);`,
  // 1 = el título salió del primer mensaje y aún se puede cambiar por uno generado (SessionTitler).
  `ALTER TABLE sessions ADD COLUMN title_auto INTEGER NOT NULL DEFAULT 0;`,
  `CREATE TABLE routines (
     id TEXT PRIMARY KEY,
     persona_id TEXT NOT NULL,
     data TEXT NOT NULL,
     next_run_at INTEGER,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX routines_persona ON routines(persona_id);

   CREATE TABLE routine_runs (
     id TEXT PRIMARY KEY,
     routine_id TEXT NOT NULL,
     started_at INTEGER NOT NULL,
     data TEXT NOT NULL
   );
   CREATE INDEX routine_runs_routine ON routine_runs(routine_id, started_at DESC);`,
  `CREATE TABLE memory_proposals (
     id TEXT PRIMARY KEY,
     persona_id TEXT NOT NULL,
     session_id TEXT NOT NULL,
     status TEXT NOT NULL,
     data TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX memory_proposals_persona ON memory_proposals(persona_id, status, created_at DESC);`,
  // Revisión de planes (docs/decisions/0040): el plan con sus comentarios en `data`, cada versión aparte.
  `CREATE TABLE plan_reviews (
     id TEXT PRIMARY KEY,
     session_id TEXT NOT NULL,
     data TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   );
   CREATE INDEX plan_reviews_session ON plan_reviews(session_id, updated_at DESC);

   CREATE TABLE plan_versions (
     plan_id TEXT NOT NULL,
     version INTEGER NOT NULL,
     text TEXT NOT NULL,
     PRIMARY KEY (plan_id, version)
   );`,
  // Preguntas del agente (AskUserQuestion y clarify, docs/decisions/0041).
  `CREATE TABLE question_sets (
     id TEXT PRIMARY KEY,
     session_id TEXT NOT NULL,
     source TEXT NOT NULL,
     status TEXT NOT NULL,
     data TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX question_sets_session ON question_sets(session_id, created_at DESC);
   CREATE INDEX question_sets_status ON question_sets(status);`,
  // Sesiones sueltas (docs/decisions/0046): tipo ("persona" | "loose") y runtime de cada sesión.
  `ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'persona';
   ALTER TABLE sessions ADD COLUMN runtime TEXT;`,
  // Nodos (docs/decisions/0046, fase 2): máquinas emparejadas y espejo de sus sesiones.
  `CREATE TABLE nodes (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     token_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_seen_at INTEGER,
     version TEXT,
     runtimes_json TEXT NOT NULL DEFAULT '[]'
   );
   ALTER TABLE sessions ADD COLUMN node_id TEXT;
   CREATE INDEX sessions_node ON sessions(node_id);`,
  // Selector de environment: '' = sin carpeta; NULL = aún sin calcular (backfillEnvironment).
  `ALTER TABLE sessions ADD COLUMN environment TEXT;`,
  // Chats de agentes: quién abrió cada sesión. Las anteriores se deducen de su padre, su título y las rutinas.
  `ALTER TABLE sessions ADD COLUMN started_by TEXT NOT NULL DEFAULT 'you';
   UPDATE sessions SET started_by = CASE
     WHEN parent_session_id IS NOT NULL THEN 'agent'
     WHEN title LIKE 'Review: %' THEN 'review'
     WHEN title LIKE 'Arena: %' THEN 'arena'
     WHEN title LIKE 'Debate: %' THEN 'debate'
     WHEN id IN (SELECT json_extract(data, '$.sessionId') FROM routine_runs) THEN 'routine'
     ELSE 'you' END;`,
  // Por qué se paró cada sesión (avisos al coordinador y session_status).
  `ALTER TABLE sessions ADD COLUMN stop_reason TEXT;
   ALTER TABLE sessions ADD COLUMN stopped_at INTEGER;`,
];

/** Abre la base (o `:memory:` en tests) y aplica las migraciones pendientes. */
export function openDatabase(path: string): Database {
  const db = new Database(path, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA foreign_keys = ON");
  const version = (db.query("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.run(MIGRATIONS[i]!);
      db.run(`PRAGMA user_version = ${i + 1}`);
    })();
  }
  return db;
}

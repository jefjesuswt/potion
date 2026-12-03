import type { Database } from "bun:sqlite";
import { Routine, type RoutineRun } from "../protocol/index.ts";

/** Las rutinas guardadas antes de un campo nuevo lo reciben con su valor por defecto. */
const parseRoutine = (data: string): Routine => Routine.parse(JSON.parse(data));

/** Persistencia SQLite de rutinas programadas y su historial de corridas. */
export class RoutineRepository {
  constructor(private readonly db: Database) {}

  list(personaId?: string): Routine[] {
    const rows = personaId
      ? (this.db.query("SELECT data FROM routines WHERE persona_id = $personaId ORDER BY updated_at DESC").all({ personaId }) as DataRow[])
      : (this.db.query("SELECT data FROM routines ORDER BY updated_at DESC").all() as DataRow[]);
    return rows.map((r) => parseRoutine(r.data));
  }

  get(id: string): Routine | null {
    const row = this.db.query("SELECT data FROM routines WHERE id = $id").get({ id }) as DataRow | null;
    return row ? parseRoutine(row.data) : null;
  }

  save(routine: Routine): void {
    this.db
      .query(
        `INSERT INTO routines (id, persona_id, data, next_run_at, updated_at)
         VALUES ($id, $personaId, $data, $nextRunAt, $updatedAt)
         ON CONFLICT(id) DO UPDATE SET persona_id = $personaId, data = $data, next_run_at = $nextRunAt, updated_at = $updatedAt`,
      )
      .run({
        id: routine.id,
        personaId: routine.personaId,
        data: JSON.stringify(routine),
        nextRunAt: routine.nextRunAt,
        updatedAt: routine.updatedAt,
      });
  }

  delete(id: string): boolean {
    const res = this.db.query("DELETE FROM routines WHERE id = $id").run({ id });
    this.db.query("DELETE FROM routine_runs WHERE routine_id = $id").run({ id });
    return res.changes > 0;
  }

  saveRun(run: RoutineRun): void {
    this.db
      .query(
        `INSERT INTO routine_runs (id, routine_id, started_at, data)
         VALUES ($id, $routineId, $startedAt, $data)
         ON CONFLICT(id) DO UPDATE SET data = $data`,
      )
      .run({ id: run.id, routineId: run.routineId, startedAt: run.startedAt, data: JSON.stringify(run) });
  }

  getRun(id: string): RoutineRun | null {
    const row = this.db.query("SELECT data FROM routine_runs WHERE id = $id").get({ id }) as DataRow | null;
    return row ? (JSON.parse(row.data) as RoutineRun) : null;
  }

  listRuns(routineId: string, limit = 20): RoutineRun[] {
    const rows = this.db
      .query("SELECT data FROM routine_runs WHERE routine_id = $routineId ORDER BY started_at DESC LIMIT $limit")
      .all({ routineId, limit }) as DataRow[];
    return rows.map((r) => JSON.parse(r.data) as RoutineRun);
  }
}

type DataRow = { data: string };

import type { Database } from "bun:sqlite";
import type { QuestionSet, QuestionSetStatus } from "../protocol/index.ts";

/** Persistencia de los sets de preguntas del agente: pendientes y respondidos sobreviven a reinicios. */
export class QuestionRepository {
  constructor(private readonly db: Database) {}

  save(set: QuestionSet): void {
    this.db
      .query(
        `INSERT INTO question_sets (id, session_id, source, status, data, created_at)
         VALUES ($id, $sessionId, $source, $status, $data, $createdAt)
         ON CONFLICT(id) DO UPDATE SET status = $status, data = $data`,
      )
      .run({ id: set.id, sessionId: set.sessionId, source: set.source, status: set.status, data: JSON.stringify(set), createdAt: set.createdAt });
  }

  get(id: string): QuestionSet | null {
    const row = this.db.query("SELECT data FROM question_sets WHERE id = $id").get({ id }) as { data: string } | null;
    return row ? (JSON.parse(row.data) as QuestionSet) : null;
  }

  list(filter: { sessionId?: string; status?: QuestionSetStatus } = {}): QuestionSet[] {
    const where: string[] = [];
    const params: Record<string, string> = {};
    if (filter.sessionId) {
      where.push("session_id = $sessionId");
      params.sessionId = filter.sessionId;
    }
    if (filter.status) {
      where.push("status = $status");
      params.status = filter.status;
    }
    const sql = `SELECT data FROM question_sets${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC`;
    return (this.db.query(sql).all(params) as { data: string }[]).map((r) => JSON.parse(r.data) as QuestionSet);
  }
}

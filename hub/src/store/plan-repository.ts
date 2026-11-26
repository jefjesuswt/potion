import type { Database } from "bun:sqlite";
import type { PlanReview } from "../protocol/index.ts";

/** Persistencia SQLite de los planes: el plan (metadatos y comentarios) y el texto de cada versión. */
export class PlanRepository {
  constructor(private readonly db: Database) {}

  save(plan: PlanReview): void {
    this.db
      .query(
        `INSERT INTO plan_reviews (id, session_id, data, updated_at) VALUES ($id, $sessionId, $data, $updatedAt)
         ON CONFLICT(id) DO UPDATE SET data = $data, updated_at = $updatedAt`,
      )
      .run({ id: plan.id, sessionId: plan.sessionId, data: JSON.stringify(plan), updatedAt: plan.updatedAt });
  }

  saveVersion(planId: string, version: number, text: string): void {
    this.db.query("INSERT OR REPLACE INTO plan_versions (plan_id, version, text) VALUES ($planId, $version, $text)").run({ planId, version, text });
  }

  get(id: string): PlanReview | null {
    const row = this.db.query("SELECT data FROM plan_reviews WHERE id = $id").get({ id }) as { data: string } | null;
    return row ? (JSON.parse(row.data) as PlanReview) : null;
  }

  /** El plan de una sesión (hay uno por sesión). */
  forSession(sessionId: string): PlanReview | null {
    const row = this.db
      .query("SELECT data FROM plan_reviews WHERE session_id = $sessionId ORDER BY updated_at DESC LIMIT 1")
      .get({ sessionId }) as { data: string } | null;
    return row ? (JSON.parse(row.data) as PlanReview) : null;
  }

  list(sessionId?: string): PlanReview[] {
    const rows = (
      sessionId
        ? this.db.query("SELECT data FROM plan_reviews WHERE session_id = $sessionId ORDER BY updated_at DESC").all({ sessionId })
        : this.db.query("SELECT data FROM plan_reviews ORDER BY updated_at DESC").all()
    ) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as PlanReview);
  }

  text(planId: string, version: number): string | null {
    const row = this.db.query("SELECT text FROM plan_versions WHERE plan_id = $planId AND version = $version").get({ planId, version }) as
      | { text: string }
      | null;
    return row?.text ?? null;
  }
}

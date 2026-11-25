import type { Database } from "bun:sqlite";
import type { MemoryProposal, MemoryProposalStatus } from "../protocol/index.ts";

/** Persistencia SQLite de propuestas de memoria generadas por `reflect`. */
export class MemoryProposalRepository {
  constructor(private readonly db: Database) {}

  save(proposal: MemoryProposal): void {
    this.db
      .query(
        `INSERT INTO memory_proposals (id, persona_id, session_id, status, data, created_at)
         VALUES ($id, $personaId, $sessionId, $status, $data, $createdAt)
         ON CONFLICT(id) DO UPDATE SET status = $status, data = $data`,
      )
      .run({
        id: proposal.id,
        personaId: proposal.personaId,
        sessionId: proposal.sessionId,
        status: proposal.status,
        data: JSON.stringify(proposal),
        createdAt: proposal.createdAt,
      });
  }

  get(id: string): MemoryProposal | null {
    const row = this.db.query("SELECT data FROM memory_proposals WHERE id = $id").get({ id }) as { data: string } | null;
    return row ? (JSON.parse(row.data) as MemoryProposal) : null;
  }

  hasForSession(sessionId: string): boolean {
    return this.db.query("SELECT 1 FROM memory_proposals WHERE session_id = $sessionId LIMIT 1").get({ sessionId }) !== null;
  }

  list(filter: { personaId?: string; status?: MemoryProposalStatus } = {}): MemoryProposal[] {
    const where: string[] = [];
    const params: Record<string, string> = {};
    if (filter.personaId) {
      where.push("persona_id = $personaId");
      params.personaId = filter.personaId;
    }
    if (filter.status) {
      where.push("status = $status");
      params.status = filter.status;
    }
    const sql = `SELECT data FROM memory_proposals${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY created_at DESC`;
    const rows = this.db.query(sql).all(params) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as MemoryProposal);
  }
}

import type { Database } from "bun:sqlite";
import type { SessionEvent } from "../protocol/index.ts";

export type StoredEvent = { seq: number; sessionId: string; ts: number; event: SessionEvent };

/** Log de eventos con `seq` global y monotónico. Sirve para el historial y para el replay al reconectar. */
export class EventRepository {
  constructor(private readonly db: Database) {}

  append(sessionId: string, ts: number, event: SessionEvent): number {
    const row = this.db
      .query("INSERT INTO events (session_id, ts, event) VALUES ($sessionId, $ts, $event) RETURNING seq")
      .get({ sessionId, ts, event: JSON.stringify(event) }) as { seq: number };
    return row.seq;
  }

  lastSeq(): number {
    const row = this.db.query("SELECT COALESCE(MAX(seq), 0) AS seq FROM events").get() as { seq: number };
    return row.seq;
  }

  after(seq: number, limit = 500): StoredEvent[] {
    return this.map(
      this.db.query("SELECT * FROM events WHERE seq > $seq ORDER BY seq LIMIT $limit").all({ seq, limit }),
    );
  }

  forSession(sessionId: string, afterSeq = 0, limit = 500): StoredEvent[] {
    return this.map(
      this.db
        .query("SELECT * FROM events WHERE session_id = $sessionId AND seq > $afterSeq ORDER BY seq LIMIT $limit")
        .all({ sessionId, afterSeq, limit }),
    );
  }

  private map(rows: unknown[]): StoredEvent[] {
    return (rows as { seq: number; session_id: string; ts: number; event: string }[]).map((r) => ({
      seq: r.seq,
      sessionId: r.session_id,
      ts: r.ts,
      event: JSON.parse(r.event) as SessionEvent,
    }));
  }
}

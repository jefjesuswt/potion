import type { Database } from "bun:sqlite";
import type { Card } from "../protocol/index.ts";

/**
 * Tarjetas del kanban. Cada tarjeta se guarda como un documento JSON: siempre se lee y se
 * escribe entera, y un solo usuario no necesita más normalización.
 */
export class CardRepository {
  constructor(private readonly db: Database) {}

  save(card: Card): void {
    this.db
      .query(
        `INSERT INTO cards (id, project_dir, status, data, updated_at) VALUES ($id, $projectDir, $status, $data, $updatedAt)
         ON CONFLICT(id) DO UPDATE SET status = $status, data = $data, updated_at = $updatedAt`,
      )
      .run({ id: card.id, projectDir: card.projectDir, status: card.status, data: JSON.stringify(card), updatedAt: card.updatedAt });
  }

  get(id: string): Card | null {
    const row = this.db.query("SELECT data FROM cards WHERE id = $id").get({ id }) as { data: string } | null;
    return row ? (JSON.parse(row.data) as Card) : null;
  }

  list(projectDir?: string): Card[] {
    const rows = projectDir
      ? this.db.query("SELECT data FROM cards WHERE project_dir = $projectDir ORDER BY updated_at DESC").all({ projectDir })
      : this.db.query("SELECT data FROM cards ORDER BY updated_at DESC").all();
    return (rows as { data: string }[]).map((r) => JSON.parse(r.data) as Card);
  }
}

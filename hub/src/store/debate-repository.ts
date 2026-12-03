import type { Database } from "bun:sqlite";
import type { Debate } from "../protocol/index.ts";

export type StoredDebate = {
  debate: Debate;
  /** Por persona: índice en `debate.turns` hasta donde ya se le entregó. */
  seen: Record<string, number>;
  projectDir?: string;
};

/**
 * Debates en grupo persistidos en SQLite. Igual que CardRepository: cada debate se guarda
 * entero como JSON junto con los índices de lectura (`seen`) y su carpeta de proyecto.
 */
export class DebateRepository {
  constructor(private readonly db: Database) {}

  save(entry: StoredDebate): void {
    const { debate, seen, projectDir } = entry;
    this.db
      .query(
        `INSERT INTO debates (id, status, data, seen, project_dir, updated_at)
         VALUES ($id, $status, $data, $seen, $projectDir, $updatedAt)
         ON CONFLICT(id) DO UPDATE SET status = $status, data = $data, seen = $seen, project_dir = $projectDir, updated_at = $updatedAt`,
      )
      .run({
        id: debate.id,
        status: debate.status,
        data: JSON.stringify(debate),
        seen: JSON.stringify(seen),
        projectDir: projectDir ?? null,
        updatedAt: debate.updatedAt,
      });
  }

  get(id: string): StoredDebate | null {
    const row = this.db.query("SELECT data, seen, project_dir FROM debates WHERE id = $id").get({ id }) as Row | null;
    return row ? toStored(row) : null;
  }

  list(): StoredDebate[] {
    const rows = this.db.query("SELECT data, seen, project_dir FROM debates ORDER BY updated_at DESC").all() as Row[];
    return rows.map(toStored);
  }
}

type Row = { data: string; seen: string; project_dir: string | null };

function toStored(r: Row): StoredDebate {
  const raw = JSON.parse(r.data) as Omit<Debate, "goal"> & { goal?: Debate["goal"] };
  const debate: Debate = { ...raw, goal: raw.goal ?? { kind: "free" } };
  return {
    debate,
    seen: JSON.parse(r.seen) as Record<string, number>,
    projectDir: r.project_dir ?? undefined,
  };
}

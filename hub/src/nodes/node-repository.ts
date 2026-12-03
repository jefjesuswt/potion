import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Database } from "bun:sqlite";

export type NodeRecord = {
  id: string;
  name: string;
  createdAt: number;
  lastSeenAt: number | null;
  version?: string;
  runtimes: string[];
};

type Row = {
  id: string;
  name: string;
  token_hash: string;
  created_at: number;
  last_seen_at: number | null;
  version: string | null;
  runtimes_json: string;
};

/** Hash SHA-256 en hex del token de un nodo: en SQLite nunca se guarda el token en claro. */
export function hashNodeToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Persistencia de nodos emparejados (docs/decisions/0046, fase 2).
 * Guarda solo el hash SHA-256 del token y lo compara siempre en tiempo constante.
 */
export class NodeRepository {
  private readonly newId: () => string;
  private readonly now: () => number;

  constructor(
    private readonly db: Database,
    opts: { newId?: () => string; now?: () => number } = {},
  ) {
    this.newId = opts.newId ?? (() => crypto.randomUUID());
    this.now = opts.now ?? Date.now;
  }

  /** Crea un nodo con un token nuevo de 256 bits; el token en claro se devuelve una sola vez. */
  create(name: string): { node: NodeRecord; token: string } {
    const id = this.newId();
    const token = randomBytes(32).toString("hex");
    const createdAt = this.now();
    this.db
      .query(
        `INSERT INTO nodes (id, name, token_hash, created_at, last_seen_at, version, runtimes_json)
         VALUES ($id, $name, $tokenHash, $createdAt, NULL, NULL, '[]')`,
      )
      .run({ id, name, tokenHash: hashNodeToken(token), createdAt });
    return { node: { id, name, createdAt, lastSeenAt: null, runtimes: [] }, token };
  }

  /** Valida un token contra todos los hashes en tiempo constante. */
  authenticate(token: string): NodeRecord | null {
    if (!token) return null;
    const candidate = Buffer.from(hashNodeToken(token), "hex");
    const rows = this.db.query("SELECT * FROM nodes").all() as Row[];
    let matched: Row | null = null;
    for (const row of rows) {
      const stored = Buffer.from(row.token_hash, "hex");
      if (stored.length === candidate.length && timingSafeEqual(stored, candidate)) {
        matched = row;
      }
    }
    return matched ? toRecord(matched) : null;
  }

  get(id: string): NodeRecord | null {
    const row = this.db.query("SELECT * FROM nodes WHERE id = $id").get({ id }) as Row | null;
    return row ? toRecord(row) : null;
  }

  list(): NodeRecord[] {
    const rows = this.db.query("SELECT * FROM nodes ORDER BY created_at ASC").all() as Row[];
    return rows.map(toRecord);
  }

  recordHello(id: string, info: { name?: string; version?: string; runtimes: string[]; now?: number }): NodeRecord | null {
    const existing = this.get(id);
    if (!existing) return null;
    const name = info.name?.trim() || existing.name;
    const lastSeenAt = info.now ?? this.now();
    this.db
      .query(
        `UPDATE nodes SET name = $name, version = $version, runtimes_json = $runtimesJson, last_seen_at = $lastSeenAt
         WHERE id = $id`,
      )
      .run({
        id,
        name,
        version: info.version ?? existing.version ?? null,
        runtimesJson: JSON.stringify(info.runtimes),
        lastSeenAt,
      });
    return this.get(id);
  }

  touch(id: string, now?: number): void {
    this.db.query("UPDATE nodes SET last_seen_at = $now WHERE id = $id").run({ id, now: now ?? this.now() });
  }

  remove(id: string): boolean {
    return this.db.query("DELETE FROM nodes WHERE id = $id").run({ id }).changes > 0;
  }
}

function toRecord(r: Row): NodeRecord {
  let runtimes: string[] = [];
  try {
    const parsed = JSON.parse(r.runtimes_json);
    if (Array.isArray(parsed)) runtimes = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    runtimes = [];
  }
  return {
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
    ...(r.version ? { version: r.version } : {}),
    runtimes,
  };
}

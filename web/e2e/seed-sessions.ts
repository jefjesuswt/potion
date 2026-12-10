// Seed 1.3 para el e2e (bun web/e2e/seed-sessions.ts <POTION_HOME>):
// sesiones, tarjetas con after (0053 aún no está en el hub: van en el JSON),
// un nodo offline y tres personas mínimas. Solo para hubs de prueba.
import { Database } from "bun:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openDatabase } from "../../hub/src/store/database.ts";

const home = process.argv[2];
if (!home) throw new Error("uso: seed-sessions.ts <POTION_HOME>");

const db: Database = openDatabase(join(home, "hub.sqlite"));
const now = Date.now();
const H = 3_600_000;
const D = 24 * H;

const sessions = [
  { id: "s-you-1", persona: "ada", started: "you", parent: null, title: "Ada · plan fase 2", state: "idle", env: "/home/user/coding/potion", dir: "/home/user/coding/potion", updated: now - H },
  { id: "s-you-2", persona: "kai", started: "you", parent: null, title: "Kai · bug del carrito", state: "idle", env: "/home/user/coding/kitto", dir: "/home/user/coding/kitto", updated: now - 2 * H },
  { id: "s-agent-1", persona: "kai", started: "agent", parent: "s-you-1", title: "Kai · pantalla de login", state: "waiting_permission", env: "/home/user/coding/potion", dir: "/home/user/.potion/worktrees/potion-kai1", updated: now - 30 * 60_000 },
  { id: "s-agent-2", persona: "vera", started: "agent", parent: "s-you-1", title: "Vera · verificar login", state: "stopped", env: "/home/user/coding/potion", dir: "/home/user/coding/potion", updated: now - D },
  { id: "s-agent-3", persona: "kai", started: "you", parent: null, title: "Kai · vieja parada", state: "stopped", env: "/home/user/coding/potion", dir: "/home/user/coding/potion", updated: now - 10 * D },
  { id: "s-agent-4", persona: "kai", started: "agent", parent: "s-you-1", title: "Kai · esperando hueco", state: "queued", env: "/home/user/coding/potion", dir: "/home/user/coding/potion", updated: now - 10 * 60_000 },
];

const insertSession = db.prepare(
  `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto)
   VALUES ($id, $personaId, 'persona', 'claude', NULL, $projectDir, $environment, $startedBy, $title, $state, NULL, $parent, 'opus', NULL, 'default', $createdAt, $updatedAt, 0)
   ON CONFLICT(id) DO UPDATE SET state = $state, updated_at = $updatedAt, title = $title`,
);
for (const s of sessions) {
  insertSession.run({
    id: s.id, personaId: s.persona, projectDir: s.dir, environment: s.env,
    startedBy: s.started, title: s.title, state: s.state, parent: s.parent,
    createdAt: s.updated - H, updatedAt: s.updated,
  });
}

// Historial del hilo s-you-1 → s-agent-1 (ThreadView lo fusiona por fecha).
const insertEvent = db.prepare(
  `INSERT INTO events (session_id, ts, event) VALUES ($sessionId, $ts, $event)`,
);
db.prepare(`DELETE FROM events WHERE session_id IN ('s-you-1', 's-agent-1')`).run();
insertEvent.run({
  sessionId: "s-you-1", ts: now - 25 * 60_000,
  event: JSON.stringify({ kind: "user_message", text: "mira el login, Kai", mode: "steer" }),
});
insertEvent.run({
  sessionId: "s-agent-1", ts: now - 20 * 60_000,
  event: JSON.stringify({ kind: "text", messageId: "m1", text: "voy con ello" }),
});

function card(id: string, status: string, title: string, extra: Record<string, unknown> = {}): void {
  const data = { id, projectDir: "/home/user/coding/potion", title, body: "", status, assignees: ["kai"], evidence: [], verdicts: [], comments: [], createdAt: now - H, updatedAt: now - 30 * 60_000, ...extra };
  db.prepare(
    `INSERT INTO cards (id, project_dir, status, data, updated_at) VALUES ($id, $dir, $status, $data, $now)
     ON CONFLICT(id) DO UPDATE SET status = $status, data = $data, updated_at = $now`,
  ).run({ id, dir: "/home/user/coding/potion", status, data: JSON.stringify(data), now });
}
card("card-a", "done", "Login con email");
card("card-c", "in_progress", "Migración API");
card("card-b", "in_progress", "Pantalla de login", { ownerSessionId: "s-agent-1", after: ["card-a", "card-c"] });

db.prepare(
  `INSERT INTO nodes (id, name, token_hash, created_at, last_seen_at, version, runtimes_json)
   VALUES ('laptop', 'laptop', 'test', $now, $seen, '0.0.0-test', '["claude"]')
   ON CONFLICT(id) DO UPDATE SET last_seen_at = $seen`,
).run({ now, seen: now - 5 * 60_000 });

for (const p of [{ id: "ada", name: "Ada" }, { id: "kai", name: "Kai" }, { id: "vera", name: "Vera" }]) {
  const dir = join(home, "personas", p.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "persona.yaml"), `id: ${p.id}\nname: ${p.name}\nrole: helper\nruntime: claude\nmodel: opus\n`);
  writeFileSync(join(dir, "soul.md"), `${p.name} ayuda en Potion.\n`);
}

console.log(`seed 1.3: ${sessions.length} sesiones, 3 tarjetas, 1 nodo offline`);

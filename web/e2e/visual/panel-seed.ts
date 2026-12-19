// Datos del panel del agente (panel-agente.md, «Estados en la web») sobre el hub
// de compose-hub.ts: un repo git real con cambios sin confirmar, un plan con dos
// versiones, un artefacto publicado por la sesión y seis hilos de tres agentes.
// Las tareas y los conectores viven en la memoria del hub: se contestan en el
// WebSocket del navegador (mockLive).
import type { Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const q = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);

function run(cmd: string, args: string[]): void {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd}: ${r.stderr}`);
}

const README = ["# demo-app", "", "A tiny to-do list.", "", "## Usage", "", "Run `bun dev`.", ""];
const PLAN = "# Add a README\n\nGet a newcomer running in five minutes.\n\n1. Write the intro: what the project is for.\n2. Explain `bun install` and `bun dev`.\n3. Add a license section (MIT).\n\n## Out of scope\n\n- Screenshots\n- Contributing guide\n";

export function seedPanel(home: string): string {
  const dir = join(home, "demo-app");
  mkdirSync(join(dir, "src/components"), { recursive: true });
  const git = (...a: string[]) => run("git", ["-C", dir, "-c", "user.name=T", "-c", "user.email=t@t", ...a]);
  run("git", ["init", "-q", "-b", "feat/readme", dir]);
  writeFileSync(join(dir, ".gitignore"), ".potion/\n");
  writeFileSync(join(dir, "README.md"), README.join("\n"));
  writeFileSync(join(dir, "src/components/TodoList.tsx"), "export function TodoList({ items }: { items: string[] }) {\n  return <ul>{items.map((i) => <li>{i}</li>)}</ul>;\n}\n");
  git("add", ".");
  git("commit", "-q", "-m", "init");
  writeFileSync(join(dir, "README.md"), ["# demo-app", "", "A to-do list to try Potion: add, complete and delete tasks.", "", "## Usage", "", "Run `bun install` once.", "Run `bun dev`.", "", "## License", "", "MIT", ""].join("\n"));
  writeFileSync(join(dir, "src/components/TodoList.tsx"), "export function TodoList({ items }: { items: string[] }) {\n  return <ul>{items.map((i) => <li key={i}>{i}</li>)}</ul>;\n}\n");
  writeFileSync(join(dir, "LICENSE"), "MIT License\n\nCopyright (c) 2026\n");

  const now = Date.now();
  const min = 60_000;
  const art = join(dir, ".potion/artifacts/demo");
  mkdirSync(join(art, "v2"), { recursive: true });
  writeFileSync(join(art, "v2/index.html"), "<h1>Demo</h1>");
  const versions = [1, 2].map((version) => ({ version, createdAt: now - 9 * min, sessionId: "s-panel" }));
  writeFileSync(join(art, "artifact.json"), JSON.stringify({ name: "demo", title: "README preview", entry: "index.html", latest: 2, versions }));

  const sql: string[] = [];
  const session = (id: string, persona: string, title: string, state: string, parent: string | null, at: number, cwd: string) =>
    sql.push(
      `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES (${q(id)}, ${q(persona)}, 'persona', 'claude', NULL, ${q(cwd)}, ${q(cwd)}, ${parent ? "'agent'" : "'you'"}, ${q(title)}, ${q(state)}, NULL, ${q(parent)}, 'haiku', 'medium', 'default', ${at - 5 * min}, ${at}, 0);`,
    );
  const event = (id: string, at: number, e: Record<string, unknown>) =>
    sql.push(`INSERT INTO events (session_id, ts, event) VALUES (${q(id)}, ${at}, ${q(JSON.stringify(e))});`);

  session("s-panel", "kai", "Add a README", "idle", null, now - min, dir);
  event("s-panel", now - 8 * min, { kind: "user_message", text: "Add a README and ask the team to check it.", mode: "steer" });
  event("s-panel", now - 7 * min, { kind: "user_message", text: "The intro reads well.", mode: "queue", from: { kind: "agent", sessionId: "s-p-rex2", personaId: "rex" } });
  event("s-panel", now - 2 * min, { kind: "text", messageId: "m1", text: "The README is written. It says what **demo-app** is for, how to run it and which license it uses. Rex is reviewing it now." });
  event("s-panel", now - min, { kind: "turn_end", outcome: "success", numTurns: 2, costUsd: 0.04, usage: { inputTokens: 1_000, outputTokens: 900, cacheReadTokens: 100_000, cacheCreationTokens: 3_000 } });
  session("s-p-rex", "rex", "Review the README", "idle", "s-panel", now - 4 * min, dir);
  session("s-p-rex2", "rex", "Review the intro", "idle", "s-panel", now - 7 * min, dir);
  session("s-p-vera", "vera", "Follow the steps on a clean machine", "stopped", "s-panel", now - 26 * min, dir);
  session("s-p-vera2", "vera", "Check the links", "stopped", "s-panel", now - 50 * min, dir);
  session("s-p-ada", "ada", "Split the docs work", "idle", "s-panel", now - 130 * min, dir);
  session("s-p-ada2", "ada", "Plan the docs", "idle", "s-panel", now - 190 * min, dir);
  event("s-p-rex", now - 4 * min, { kind: "text", messageId: "r1", text: "Reading the README now." });

  // Sesión sin nada: todos los vacíos, en una carpeta que no es un repo.
  const plain = join(home, "notes");
  mkdirSync(plain, { recursive: true });
  session("s-panel-empty", "kai", "Just started", "idle", null, now - 3 * min, plain);

  const plan = {
    id: "plan-p", sessionId: "s-panel", personaId: "kai", projectDir: dir, title: "Add a README", status: "approved", awaiting: false,
    versions: [1, 2].map((version) => ({ version, author: "agent", createdAt: now - 9 * min, path: null })),
    comments: ["c-1", "c-2"].map((id) => ({ id, version: 1, block: 1, quote: "Intro", text: "Say what it is for.", createdAt: now - 9 * min, sent: true })),
    createdAt: now - 9 * min, updatedAt: now - 9 * min,
  };
  sql.push(
    `INSERT INTO plan_reviews (id, session_id, data, updated_at) VALUES ('plan-p', 's-panel', ${q(JSON.stringify(plan))}, ${plan.updatedAt});`,
    `INSERT INTO plan_versions (plan_id, version, text) VALUES ('plan-p', 1, 'v1'), ('plan-p', 2, ${q(PLAN)});`,
  );
  run("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")]);
  return dir;
}

/** Contesta `commands.list` y `session.connectors` en el WebSocket; lo demás va al hub de prueba. */
export async function mockLive(page: Page): Promise<void> {
  const answers: Record<string, unknown> = {
    "commands.list": [{ sessionId: "s-panel", commandId: "t1", description: "bun dev", status: "running", startedAt: 1, endedAt: null }],
    "session.connectors": [
      { name: "potion", status: "connected" },
      { name: "plugin:slack:slack", status: "needs-auth" },
      { name: "github", status: "failed" },
    ],
  };
  await page.routeWebSocket(/\/ws/, (ws) => {
    const hub = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string; payload?: { sessionId?: string } };
      const empty = m.payload?.sessionId === "s-panel-empty";
      if (m.type in answers && !empty) ws.send(JSON.stringify({ type: "ack", payload: { replyTo: m.id, result: answers[m.type] } }));
      else hub.send(raw);
    });
  });
}

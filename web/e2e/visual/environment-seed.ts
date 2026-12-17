// Datos de la pestaña Environment (panel-agente.md W13-W16, salud-del-repo.md)
// encima de panel-seed.ts: dos notas en la memoria de Kai y una sesión en un
// repo que lo tiene todo. El demo-app de panel-seed no tiene nada de ello.
import type { Page } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { seedPanel } from "./panel-seed.ts";

export function seedEnvironment(home: string): string {
  const dir = seedPanel(home);
  writeFileSync(join(dir, "package.json"), '{"name":"demo-app","scripts":{"test":"bun test"}}\n');
  mkdirSync(join(home, "personas/kai/memory"), { recursive: true });
  writeFileSync(
    join(home, "personas/kai/memory/MEMORY.md"),
    "- [Bun, not npm](bun.md) — Install and run everything with bun; npm rewrites the lockfile.\n- [Small commits](commits.md) — One change per commit, with its test.\n",
  );
  const full = join(home, "full-app");
  for (const d of [".potion", "tests", "docs/features", ".github/workflows"]) mkdirSync(join(full, d), { recursive: true });
  for (const f of [".potion/harness.json", "biome.json", ".github/workflows/ci.yml"]) writeFileSync(join(full, f), "{}\n");
  const now = Date.now();
  const sql = `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ('s-env-full', 'rex', 'persona', 'claude', NULL, '${full}', '${full}', 'you', 'Full repo', 'idle', NULL, NULL, 'haiku', NULL, 'default', ${now}, ${now}, 0);`;
  const r = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  return dir;
}

/** Por petición: "hold" la deja sin respuesta y "fail" la rechaza; las demás van al hub de prueba. */
export async function routeAnswers(page: Page): Promise<Map<string, "hold" | "fail">> {
  const rules = new Map<string, "hold" | "fail">();
  await page.routeWebSocket(/\/ws/, (ws) => {
    const hub = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string };
      const rule = rules.get(m.type);
      if (rule === "fail") ws.send(JSON.stringify({ type: "error", payload: { replyTo: m.id, code: "invalid_path", message: "Not a folder" } }));
      else if (!rule) hub.send(raw);
    });
  });
  return rules;
}

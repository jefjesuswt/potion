// Sesiones sueltas de las capturas Compose (docs/visual/compose/sessions-*.png):
// Claude Code y opencode en potion, potion-<worktree>, demo-app y sin
// environment. Se crean en un HOME falso para que el hub de prueba no lea el
// ~/.claude real (tarjeta 513ae43a): jsonl de Claude Code en
// <home>/.claude/projects y un `opencode` falso que responde a
// `session list --format json` y `session export <id>`.
import { chmodSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MIN = 60_000;

/** [título, runtime, carpeta (null = sin environment), minutos desde ahora]. */
const ROWS: Array<[string, "claude" | "opencode", string | null, number]> = [
  ["RequestCard en web 1.2", "opencode", "potion-388a9efa", 0],
  ["Tarjeta 39f3365f-e30f-4389-bd59-b42ce66e8a4e verificación Android", "opencode", "potion-0adf9b74", 0.2],
  ["Mejoras de UI pendientes del tablero", "claude", "potion", 0.4],
  ["Revisión tablero Web 1.4 PR #165", "claude", null, 1],
  ["Conteo de commits con git log", "claude", "demo-app", 3],
  ["Plan de modo oscuro para demo-app", "claude", "demo-app", 3.1],
  ["Ruta /card/:id en web 1.4", "opencode", "potion-2b792538", 3.2],
  ["Selección de plataforma para verificación", "claude", "demo-app", 4],
  ["Resumen del proyecto según README.md", "claude", "demo-app", 4.1],
  ["Tarjeta web 1.3", "opencode", "potion-de2cb9c7", 19],
  ["Tablero web 1.4: viva, archivo y /card/:id", "claude", null, 32],
  ["Revisión Web 1.1: chat y compositor", "claude", null, 33],
  ["Tarjeta web 1.1", "opencode", "potion-f8c7f0ff", 33.1],
  ["Tarjeta de peticiones web 1.2", "claude", null, 60],
  ["Web 1.3 sesiones y chats de agentes", "claude", null, 61],
  ["Web 1.4 tablero y tarjeta", "claude", null, 62],
];

export interface LooseHome {
  /** Variables para el proceso del hub (HOME y CLAUDE_CONFIG_DIR falsos). */
  env: Record<string, string>;
  /** Líneas extra de config.yaml (el opencode falso). */
  config: string;
  /** Id de la primera sesión de Claude Code («Mejoras de UI pendientes del tablero»). */
  claudeId: string;
}

export function seedLooseHome(root: string): LooseHome {
  const home = join(root, "fake-home");
  const code = join(home, "coding");
  const chats = join(home, ".potion", "chats", "c1");
  const now = Date.now();
  const opencode: Array<{ id: string; title: string; directory: string; updated: number }> = [];
  let claudeId = "";
  ROWS.forEach(([title, runtime, folder, mins], i) => {
    const dir = folder ? join(code, folder) : chats;
    mkdirSync(dir, { recursive: true });
    const at = now - mins * MIN;
    const id = `${runtime === "claude" ? "0c1a" : "ses_"}${String(i).padStart(4, "0")}-5e55-4a1d-9b0b-${String(1000 + i).padStart(12, "0")}`;
    if (runtime === "opencode") {
      opencode.push({ id, title, directory: dir, updated: at });
      return;
    }
    if (!claudeId) claudeId = id;
    const projects = join(home, ".claude", "projects", dir.replace(/[/.]/g, "-"));
    mkdirSync(projects, { recursive: true });
    const ts = new Date(at).toISOString();
    const base = { sessionId: id, cwd: dir, version: "2.1.0", gitBranch: "main", isSidechain: false, userType: "external" };
    const lines = [
      { type: "ai-title", aiTitle: title, sessionId: id },
      { ...base, type: "user", uuid: `${id}-u`, parentUuid: null, timestamp: ts, message: { role: "user", content: title } },
      {
        ...base,
        type: "assistant",
        uuid: `${id}-a`,
        parentUuid: `${id}-u`,
        timestamp: ts,
        message: { role: "assistant", content: [{ type: "text", text: `Listo: ${title.toLowerCase()}.` }] },
      },
    ];
    const file = join(projects, `${id}.jsonl`);
    writeFileSync(file, lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
    utimesSync(file, at / 1000, at / 1000);
  });
  // opencode falso: el hub le pregunta en cada carpeta reciente y deduplica por
  // id, así que responde con todas (las potion-<worktree> no son recientes del hub).
  const data = join(root, "opencode-sessions.json");
  writeFileSync(data, JSON.stringify(opencode));
  const bin = join(root, "opencode");
  writeFileSync(
    bin,
    `#!/usr/bin/env node
const all = require(${JSON.stringify(data)});
const [cmd, sub, arg] = process.argv.slice(2);
if (cmd === "session" && sub === "list") process.stdout.write(JSON.stringify(all));
else if (cmd === "session" && sub === "export") {
  const s = all.find((x) => x.id === arg);
  if (s) process.stdout.write(JSON.stringify({ info: s, messages: [] }));
} else if (cmd === "--version") process.stdout.write("0.0.0-fake\\n");
`,
  );
  chmodSync(bin, 0o755);
  return {
    env: { HOME: home, CLAUDE_CONFIG_DIR: join(home, ".claude") },
    config: `opencodeExecutable: ${bin}\n`,
    claudeId,
  };
}

// Hub de prueba con los mismos datos que las capturas de Compose
// (docs/visual/compose/*.png): Ada (coordinadora), Kai (worker), Vera
// (verificadora) y Rex (revisor); tres chats tuyos (uno esperando permiso) y
// una tarea de agente parada. Las tarjetas J1–J5 lo usan para sacar
// docs/visual/web/<pantalla>-<light|dark>-<phone|tablet>.png con shoot().
// El gate no debe ensuciar el worktree: por defecto escribe en `.potion/runs/`;
// para actualizar la evidencia versionada: POTION_VISUAL_UPDATE=1 bunx playwright test.
import { expect, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { seedLooseHome } from "./loose-seed.ts";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
export const OUT_DIR =
  process.env.POTION_VISUAL_UPDATE === "1"
    ? resolve(WEB_DIR, "../docs/visual/web")
    : resolve(WEB_DIR, "../.potion/runs/j1-visual");

/** Teléfono 412×915 @2.625 (1080×2400) y tableta 800×1280 @2 (1600×2560), como Compose. */
export const DEVICES = {
  phone: { width: 412, height: 915, scale: 2.625 },
  tablet: { width: 800, height: 1280, scale: 2 },
} as const;
export type Device = keyof typeof DEVICES;
export type Theme = "light" | "dark";
export const COMBOS: Array<{ theme: Theme; device: Device }> = [
  { theme: "light", device: "phone" },
  { theme: "dark", device: "phone" },
  { theme: "light", device: "tablet" },
  { theme: "dark", device: "tablet" },
];

export interface ComposeHub {
  home: string;
  httpUrl: string;
  token: string;
  stop: () => void;
  /** Apaga el hub y lo levanta en el mismo puerto y HOME: pierde lo que solo está en memoria. */
  restart: () => Promise<void>;
}

const PERSONAS = [
  { id: "ada", name: "Ada", role: "coordinador", color: "purple" },
  { id: "kai", name: "Kai", role: "worker", color: "teal" },
  { id: "vera", name: "Vera", role: "verificador", color: "amber" },
  { id: "rex", name: "Rex", role: "revisor", color: "red" },
];

/** `loose`: sesiones sueltas de sessions-*.png (loose-seed.ts) en un HOME falso; sin él,
 * POTION_LOOSE=off: el hub de prueba nunca lee el ~/.claude real (tarjeta 513ae43a).
 * `env`: variables extra del hub (p. ej. SHELL, la shell de la terminal).
 * `sessions: false`: sin sesiones (estados vacíos, p. ej. la sesión nueva sin carpetas recientes). */
export async function startComposeHub(opts: { loose?: boolean; sessions?: boolean; env?: Record<string, string> } = {}): Promise<ComposeHub> {
  const home = mkdtempSync(join(tmpdir(), "potion-web-compose-"));
  const loose = opts.loose ? seedLooseHome(home) : null;
  for (const p of PERSONAS) {
    const dir = join(home, "personas", p.id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "persona.yaml"), `id: ${p.id}\nname: ${p.name}\nrole: ${p.role}\ncolor: ${p.color}\nruntime: claude\nmodel: haiku\n`);
    writeFileSync(join(dir, "soul.md"), `${p.name}.\n`);
  }
  const config = (port: number) =>
    writeFileSync(join(home, "config.yaml"), `host: 127.0.0.1\nport: ${port}\nclaudeExecutable: unused\nsearch:\n  autostart: false\n${loose?.config ?? ""}`);
  const env = { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist"), ...(loose ? loose.env : { POTION_LOOSE: "off" }), ...opts.env };
  config(0);
  let hub = await launch(home, env);
  if (opts.sessions !== false) seed(home);
  return {
    home,
    httpUrl: hub.httpUrl,
    token: readFileSync(join(home, "token"), "utf8").trim(),
    stop: () => {
      hub.proc.kill("SIGTERM");
      removeHome(home);
    },
    restart: async () => {
      const gone = new Promise((r) => hub.proc.once("exit", r));
      hub.proc.kill("SIGTERM");
      await gone;
      config(Number(new URL(hub.httpUrl).port));
      hub = await launch(home, env);
    },
  };
}

/** El Chromium del hub sigue escribiendo su perfil un momento después de cerrarlo: se repite entero. */
function removeHome(home: string): void {
  for (let left = 50; ; left--) {
    try {
      return rmSync(home, { recursive: true, force: true });
    } catch (e) {
      if (left === 0) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

async function launch(home: string, env: NodeJS.ProcessEnv): Promise<{ proc: ChildProcess; httpUrl: string }> {
  const proc: ChildProcess = spawn("bun", ["src/main.ts"], { cwd: HUB_DIR, env, stdio: ["ignore", "pipe", "pipe"] });
  let logs = "";
  proc.stdout?.on("data", (c: Buffer) => (logs += c.toString()));
  proc.stderr?.on("data", (c: Buffer) => (logs += c.toString()));
  const deadline = Date.now() + 60_000;
  for (;;) {
    const m = /Potion hub escuchando en (ws:\/\/\S+)/.exec(logs);
    const tokenPath = join(home, "token");
    if (m && existsSync(tokenPath) && readFileSync(tokenPath, "utf8").trim()) return { proc, httpUrl: m[1]!.replace(/\/ws$/, "").replace("ws://", "http://") };
    if (Date.now() > deadline) throw new Error(`Timeout waiting for the hub.\n${logs}`);
    if (proc.exitCode !== null) throw new Error(`Hub exited (${proc.exitCode}).\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function seed(home: string): void {
  // Playwright corre en Node (sin bun:sqlite): el sqlite3 del sistema, como visual-pass.
  const now = Date.now();
  const min = 60_000;
  const env = "/home/user/coding/demo-app";
  const q = (v: string | null) => (v === null ? "NULL" : `'${v.replace(/'/g, "''")}'`);
  const rows = [
    { id: "s-commits", persona: "kai", title: "Contar commits", state: "idle", parent: null, starter: "you", at: now - 1 * min,
      text: "El autor del commit cd9e21c es Demo (demo@example.com) y es el único commit de la rama." },
    { id: "s-verify", persona: "vera", title: "Qué verificamos", state: "waiting_permission", parent: null, starter: "you", at: now - 6 * min, text: null },
    { id: "s-demo", persona: "kai", title: "De qué va demo-app", state: "idle", parent: null, starter: "you", at: now - 6 * min - 20_000,
      text: "Es una lista de tareas mínima pensada para probar Potion: permite añadir, completar y borrar tareas." },
    { id: "s-task", persona: "rex", title: "Revisar el diff", state: "idle", parent: "s-commits", starter: "agent", at: now - 30 * min, text: null },
  ];
  const sql: string[] = [];
  for (const r of rows) {
    sql.push(
      `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES (${q(r.id)}, ${q(r.persona)}, 'persona', 'claude', NULL, ${q(env)}, ${q(env)}, ${q(r.starter)}, ${q(r.title)}, ${q(r.state)}, NULL, ${q(r.parent)}, 'haiku', NULL, 'default', ${r.at - 5 * min}, ${r.at}, 0);`,
      `INSERT INTO events (session_id, ts, event) VALUES (${q(r.id)}, ${r.at - 2 * min}, ${q(JSON.stringify({ kind: "user_message", text: r.title, mode: "steer" }))});`,
    );
    if (r.text) sql.push(`INSERT INTO events (session_id, ts, event) VALUES (${q(r.id)}, ${r.at}, ${q(JSON.stringify({ kind: "text", messageId: `m-${r.id}`, text: r.text }))});`);
  }
  const res = spawnSync("sqlite3", [join(home, "hub.sqlite"), sql.join("\n")], { encoding: "utf8" });
  if (res.status !== 0) throw new Error(`sqlite: ${res.stderr}`);
}

/** Captura de la web real: tema forzado, movimiento reducido (sin animaciones a medias). */
export async function shoot(page: Page, hub: ComposeHub, path: string, screen: string, theme: Theme, device: Device, waitTestid: string): Promise<string> {
  const d = DEVICES[device];
  await page.setViewportSize({ width: d.width, height: d.height });
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${hub.httpUrl}${path}${sep}token=${hub.token}&theme=${theme}`);
  await expect(page.getByTestId(waitTestid).first()).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => document.fonts.ready);
  mkdirSync(OUT_DIR, { recursive: true });
  const file = join(OUT_DIR, `${screen}-${theme}-${device}.png`);
  await page.screenshot({ path: file });
  return file;
}

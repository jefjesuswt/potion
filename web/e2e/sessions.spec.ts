// E2E 1.3 (sesiones + tareas + environments + ciclo de vida): hub de prueba
// real + seed 1.3, capturas en escritorio y 390 px. Requiere `web/dist`
// construido (`bun run build`). No toca /board ni /card (tarjeta 1.4).
import { expect, test, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/cbe48880-7a74-4db9-8b50-4a8fb7e27f77");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let httpUrl = "";
let token = "";
let logs = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-13-"));
  writeFileSync(
    join(home, "config.yaml"),
    "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nminFreeMemoryMb: 0\nsearch:\n  autostart: false\n",
  );
  hubProc = spawn("bun", ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist"), POTION_LOOSE: "off" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  hubProc.stdout?.on("data", (c: Buffer) => (logs += c.toString()));
  hubProc.stderr?.on("data", (c: Buffer) => (logs += c.toString()));
  const tokenPath = join(home, "token");
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    const match = /Potion hub escuchando en (ws:\/\/\S+)/.exec(logs);
    if (match && existsSync(tokenPath)) {
      const t = readFileSync(tokenPath, "utf8").trim();
      if (t) {
        httpUrl = match[1]!.replace(/\/ws$/, "").replace("ws://", "http://");
        token = t;
        return;
      }
    }
    if (Date.now() > deadline) throw new Error(`Timeout esperando al hub.\n${logs}`);
    if (hubProc.exitCode !== null) throw new Error(`El hub murió (exit ${hubProc.exitCode}).\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function stopTestHub(): void {
  hubProc?.kill("SIGTERM");
  hubProc = null;
  if (home) rmSync(home, { recursive: true, force: true });
  home = "";
}

function seed(): void {
  const r = spawnSync("bun", [join(WEB_DIR, "e2e/seed-sessions.ts"), home], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`seed falló:\n${r.stdout}\n${r.stderr}`);
}

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name) });
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("1.3: sesiones, tareas, environments y archivadas", async ({ page }) => {
  seed();
  await page.goto(`${httpUrl}/?token=${token}`);
  await expect(page.getByTestId("app_shell")).toBeVisible();
  await expect(page.getByTestId("session_list")).toBeVisible();

  // Tus chats + fila de tareas con 1 trabajando.
  await expect(page.getByTestId("session_row_s-you-1")).toBeVisible();
  await expect(page.getByTestId("session_row_s-you-2")).toBeVisible();
  await expect(page.getByTestId("agent_sessions")).toContainText("1 running");

  // Tareas: las de Ada con su origen, filtro por persona.
  await page.getByTestId("agent_sessions").click();
  await expect(page.getByTestId("agent_sessions_list")).toBeVisible();
  await expect(page.getByTestId("agent_session_row_s-agent-1")).toContainText("from Ada", { timeout: 15000 });
  await page.getByTestId("agent_sessions_persona").filter({ hasText: "Vera" }).click();
  await expect(page.getByTestId("agent_session_row_s-agent-2")).toBeVisible();
  await expect(page.getByTestId("agent_session_row_s-agent-1")).toBeHidden();
  await page.goBack();

  // Environments: potion esconde la de kitto.
  await expect(page.getByTestId("env_selector")).toBeVisible();
  // Menú propio del kit (sin <select> nativo).
  await page.getByTestId("env_selector").getByRole("button").click();
  await page.getByRole("option", { name: "potion", exact: true }).click();
  await expect(page.getByTestId("session_row_s-you-2")).toBeHidden();
  await expect(page.getByTestId("session_row_s-you-1")).toBeVisible();
  await page.getByTestId("env_selector").getByRole("button").click();
  await page.getByRole("option", { name: "All environments" }).click();

  // Archivadas: la de hace 10 días plegada, la de ayer a la vista.
  await expect(page.getByTestId("session_list_archived")).toContainText("Stopped · 1");
  await expect(page.getByTestId("session_row_s-agent-3")).toBeHidden();
  await page.getByTestId("session_list_archived").click();
  await expect(page.getByTestId("session_row_s-agent-3")).toBeVisible();
  await page.getByTestId("session_filter_active").click();

  // Hilos desde el panel (panel-agente.md W5): uno por agente; el resto, en /agent-sessions, abre el hilo (no la sesión).
  await page.goto(`${httpUrl}/session/s-you-1?token=${token}`);
  await page.getByTestId("open_agent_btn").click();
  await expect(page.locator('[data-testid^="agent_thread_"]')).toHaveCount(2);
  await expect(page.getByTestId("agent_thread_s-agent-4")).toContainText("Kai · Queued");
  await expect(page.getByTestId("agent_threads_more")).toHaveText("1 more");
  await page.getByTestId("agent_threads_more").click();
  await page.getByTestId("agent_session_row_s-agent-1").click();
  await expect(page.getByTestId("thread_view")).toBeVisible();
  await expect(page.getByTestId("thread_view")).toContainText("Kai · pantalla de login");
  await expect(page.getByTestId("thread_view")).toContainText("mira el login, Kai");
  await expect(page.getByTestId("thread_view")).toContainText("voy con ello");
  // card_blocked_by: la UI lo enseña cuando el hub manda `after` (0053, aún
  // no en el hub: el WS lo recorta; cubierto en unit con fixture).
  await expect(page.getByTestId("thread_send_hint")).toBeVisible();
  await expect(page.getByTestId("thread_send_btn")).toBeVisible();
  await page.getByTestId("thread_note_btn").click();
  await expect(page.getByTestId("thread_note_na")).toContainText("Annotating needs the hub change");

  // Sueltas: enlace a nueva sesión con máquina, recientes y explorador.
  await page.goto(`${httpUrl}/loose?token=${token}`);
  await expect(page.getByTestId("loose_list")).toBeVisible();
  await page.getByTestId("loose_new").click();
  await expect(page.getByTestId("loose_new_screen")).toBeVisible();
  await expect(page.getByTestId("loose_pick_machine")).toBeVisible();
  // Este hub corre con POTION_LOOSE=off: sin runtimes, aviso como LooseNew.kt
  // (el explorador de carpetas lo cubre visual-j4.spec.ts, con runtimes).
  await expect(page.getByTestId("loose_no_runtimes")).toContainText("No runtimes installed");

  // Parada: nota de cierre legible.
  await page.goto(`${httpUrl}/session/s-agent-2?token=${token}`);
  await expect(page.getByTestId("session_stopped_note")).toBeVisible();

  await shot(page, "sessions-desktop.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${httpUrl}/?token=${token}`);
  await expect(page.getByTestId("session_list")).toBeVisible();
  await shot(page, "sessions-mobile.png");
});

test("/tasks redirects to /agent-sessions", async ({ page }) => {
  seed();
  await page.goto(`${httpUrl}/tasks?token=${token}`);
  await expect(page).toHaveURL(/\/agent-sessions$/);
  await expect(page.getByTestId("agent_sessions_list")).toBeVisible();
});

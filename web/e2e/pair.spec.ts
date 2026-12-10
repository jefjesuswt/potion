// E2E de emparejar (emparejar.md estados 1-5): sin token sale pair_screen;
// token malo deja pair_error; token bueno conecta; recarga sigue conectada;
// ?token= conecta y limpia la URL. Playwright levanta su propio hub
// (POTION_HOME temporal) y su propio Chromium, como smoke.spec.ts.
import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUNS = resolve(WEB_DIR, "../.potion/runs/88adac16-e9de-40d1-a226-d96a6f81c6f2");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let httpUrl = "";
let token = "";
let logs = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-pair-"));
  writeFileSync(join(home, "config.yaml"), "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nsearch:\n  autostart: false\n");
  hubProc = spawn("bun", ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist") },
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
    if (Date.now() > deadline) throw new Error(`Timeout esperando al hub de prueba.\n${logs}`);
    if (hubProc.exitCode !== null) throw new Error(`El hub de prueba murió (exit ${hubProc.exitCode}).\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function stopTestHub(): void {
  hubProc?.kill("SIGTERM");
  hubProc = null;
  if (home) rmSync(home, { recursive: true, force: true });
  home = "";
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("emparejar: pantalla, error, conexión, recarga y ?token= limpio", async ({ page }) => {
  mkdirSync(RUNS, { recursive: true });
  // 1. Sin token: pantalla de emparejar, sin app.
  await page.goto(`${httpUrl}/`);
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await expect(page.getByTestId("pair_input")).toBeVisible();
  await expect(page.getByTestId("pair_button")).toBeVisible();
  await expect(page.getByTestId("session_list")).toBeHidden();
  await page.screenshot({ path: join(RUNS, "pair-screen.png") });

  // 2. Token malo: error claro, sigue la pantalla… y no se guarda: al
  // recargar sigue pair_screen pero sin error (no pisa ningún bueno).
  await page.getByTestId("pair_input").fill("token-malo-e2e");
  await page.getByTestId("pair_button").click();
  await expect(page.getByTestId("pair_error")).toContainText("Token rejected");
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await page.screenshot({ path: join(RUNS, "pair-error.png") });
  await page.reload();
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await expect(page.getByTestId("pair_error")).toBeHidden();

  // 3. Token bueno: conecta, sale la app y se esconde la pantalla.
  await page.getByTestId("pair_input").fill(token);
  await page.getByTestId("pair_button").click();
  await expect(page.getByTestId("session_list")).toBeVisible();
  await expect(page.getByTestId("pair_screen")).toBeHidden();
  await expect(page.getByTestId("connection_status")).toBeHidden();
  await page.screenshot({ path: join(RUNS, "pair-connected.png") });

  // 6. Ajustes → Hub → Unpair vuelve a la pantalla (aquí, con recarga de por medio no hace falta).
  await page.goto(`${httpUrl}/settings`);
  await expect(page.getByTestId("settings_index")).toBeVisible();
  await page.getByTestId("settings_nav_hub").click();
  await expect(page.getByTestId("settings_section_hub")).toBeVisible();
  await page.getByTestId("unpair_button").click();
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await expect(page.getByTestId("session_list")).toBeHidden();
  await page.screenshot({ path: join(RUNS, "pair-unpaired.png") });

  // 3b. Re-emparejar (desde /: el token se borró de verdad) y 4. recargar.
  await page.goto(`${httpUrl}/`);
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await page.getByTestId("pair_input").fill(token);
  await page.getByTestId("pair_button").click();
  await expect(page.getByTestId("session_list")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("session_list")).toBeVisible();
  await expect(page.getByTestId("pair_screen")).toBeHidden();

  // 5. ?token=: conecta y la URL queda limpia (sin el valor).
  await page.goto(`${httpUrl}/?token=${token}`);
  await expect(page.getByTestId("session_list")).toBeVisible();
  expect(page.url()).not.toContain("token=");
  expect(page.url()).not.toContain(token.slice(0, 8));

  // 5b. ?token= malo: no se guarda y la URL queda limpia igual (sin nada
  // bueno guardado de antes: se limpia el almacenamiento primero).
  await page.evaluate(() => window.localStorage.clear());
  await page.goto(`${httpUrl}/?token=token-malo-e2e`);
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await expect(page.getByTestId("pair_error")).toContainText("Token rejected");
  expect(page.url()).not.toContain("token=");
});

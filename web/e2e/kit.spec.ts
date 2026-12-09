// E2E del kit (Web 1.0, componentes.md): /kit (solo dev) enseña todos los
// componentes en claro y en oscuro, en escritorio y a 390 px. Reutiliza el
// arranque de hub de prueba de smoke.spec.ts. Requiere `web/dist` construido.
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/327ae404-d83f-4154-8149-397fa05b5313");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let httpUrl = "";
let token = "";
let logs = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-kit-"));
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

test.use({ video: { mode: "on", size: { width: 1280, height: 900 } } });

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

async function shot(page: Page, theme: "light" | "dark", width: number, name: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${httpUrl}/kit?kit=1&theme=${theme}&token=${token}`);
  await expect(page.getByTestId("kit_page")).toBeVisible();
  for (const s of ["buttons", "chips", "cards", "rows", "tabs", "sheet", "toast", "empty", "loading", "banners"])
    await expect(page.getByTestId(`kit_section_${s}`)).toBeVisible();
  // La hoja es un overlay real: se abre encima del contenido y se cierra con ✕.
  await page.getByTestId("kit_sheet_open").click();
  await expect(page.getByTestId("kit_sheet_panel")).toBeVisible();
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name.replace(".png", "-sheet.png")) });
  await page.getByTestId("kit_sheet_close").click();
  await expect(page.getByTestId("kit_sheet_panel")).toBeHidden();
  await page.screenshot({ path: join(RUN_DIR, name), fullPage: true });
}

test("kit claro/oscuro en escritorio y a 390 px", async ({ page }) => {
  await shot(page, "light", 1280, "kit-light-desktop.png");
  await shot(page, "dark", 1280, "kit-dark-desktop.png");
  await shot(page, "light", 390, "kit-light-390.png");
  await shot(page, "dark", 390, "kit-dark-390.png");
  const vpath = await page.video()?.path();
  await page.close();
  if (vpath) {
    const { copyFileSync } = await import("node:fs");
    copyFileSync(vpath, join(RUN_DIR, "kit-tour.webm"));
  }
});

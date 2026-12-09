// E2E del kit (Web 1.0, componentes.md): /kit existe SOLO en dev
// (import.meta.env.DEV), así que este spec levanta `vite dev` en el puerto
// 5199 y no el build de prod. Cubre claro/oscuro × escritorio/390 px.
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/327ae404-d83f-4154-8149-397fa05b5313");
const DEV_PORT = 5199;
const BASE = `http://127.0.0.1:${DEV_PORT}`;
const START_TIMEOUT_MS = 60_000;

let viteProc: ChildProcess | null = null;
let logs = "";

async function startViteDev(): Promise<void> {
  viteProc = spawn("bunx", ["vite", "--port", String(DEV_PORT), "--strictPort"], {
    cwd: WEB_DIR,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  viteProc.stdout?.on("data", (c: Buffer) => (logs += c.toString()));
  viteProc.stderr?.on("data", (c: Buffer) => (logs += c.toString()));
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      // Aún arrancando.
    }
    if (Date.now() > deadline) throw new Error(`Timeout esperando a vite dev.\n${logs}`);
    if (viteProc.exitCode !== null) throw new Error(`vite dev murió (exit ${viteProc.exitCode}).\n${logs}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

function stopViteDev(): void {
  viteProc?.kill("SIGTERM");
  viteProc = null;
}

test.use({ video: { mode: "on", size: { width: 1280, height: 900 } } });

test.beforeAll(startViteDev);
test.afterAll(stopViteDev);

async function shot(page: Page, theme: "light" | "dark", width: number, name: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${BASE}/kit?theme=${theme}`);
  await expect(page.getByTestId("kit_page")).toBeVisible();
  for (const s of ["buttons", "chips", "cards", "rows", "tabs", "sheet", "toast", "empty", "loading", "banners"])
    await expect(page.getByTestId(`kit_section_${s}`)).toBeVisible();
  await expect(page.getByTestId("kit_icon_button_active")).toBeVisible();
  // La fila pulsable se activa por teclado: foco + Enter abre la hoja (overlay real), Escape la cierra.
  await page.getByTestId("kit_list_row").nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("kit_sheet_panel")).toBeVisible();
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name.replace(".png", "-sheet.png")) });
  await page.keyboard.press("Escape");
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

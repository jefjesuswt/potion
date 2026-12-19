// E2E de la tarjeta 1.2 (tarjeta-de-peticion.md, clarify.md, plan-review.md,
// blast-radius.md): /requests existe SOLO en dev (igual que /kit), así que
// este spec levanta `vite dev` y saca capturas en claro/oscuro ×
// escritorio/390 px. El montaje real en el chat es de la tarjeta 1.1.
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/8d0ce72e-fdc4-44f5-b87d-d2c971ea0d33");
const DEV_PORT = 5198;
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

const SECTIONS = [
  "perm_plain",
  "perm_impact",
  "questions_pending",
  "questions_answered",
  "questions_expired",
  "questions_placement",
  "plan_cards",
  "plan_summary",
  "plan_doc",
  "plan_doc_approved",
  "plan_error",
];

async function shot(page: Page, theme: "light" | "dark", width: number, name: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${BASE}/requests?theme=${theme}`);
  await expect(page.getByTestId("requests_page")).toBeVisible();
  for (const s of SECTIONS) await expect(page.getByTestId(`requests_section_${s}`)).toBeVisible({ timeout: 10_000 });
  // Interacción: marcar Solo permisos y escribir nota en la abierta.
  const q1b = page.getByTestId("q_qs-clarify-1_Q1_b");
  if (await q1b.isVisible()) await q1b.click();
  // Por pasos (tarea a1321e77): Q1 → Q2 → Q3 (abierta) → resumen → enviar.
  await page.getByTestId("questions_next_qs-clarify-1").click();
  await page.getByTestId("questions_next_qs-clarify-1").click();
  await page.getByTestId("q_note_qs-clarify-1_Q3").fill("ntfy en el hub");
  await page.getByTestId("questions_next_qs-clarify-1").click();
  await page.getByTestId("questions_submit_qs-clarify-1").click();
  await expect(page.getByTestId("requests_last")).toContainText("ntfy en el hub");
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name), fullPage: true });
}

test("requests claro/oscuro en escritorio y a 390 px", async ({ page }) => {
  await shot(page, "light", 1280, "requests-light-desktop.png");
  await shot(page, "dark", 1280, "requests-dark-desktop.png");
  await shot(page, "light", 390, "requests-light-390.png");
  await shot(page, "dark", 390, "requests-dark-390.png");
  const vpath = await page.video()?.path();
  await page.close();
  if (vpath) {
    const { copyFileSync } = await import("node:fs");
    copyFileSync(vpath, join(RUN_DIR, "requests-tour.webm"));
  }
});

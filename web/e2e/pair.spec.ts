// E2E de emparejar (emparejar.md estados 1-9): sin token sale pair_screen;
// token malo deja pair_error; token bueno conecta; recarga sigue conectada;
// ?token= conecta y limpia la URL; PIN malo da error del hub; PIN bueno
// conecta; el diálogo "Pair another device" enseña URL, PIN y cuenta atrás.
// Playwright levanta su propio hub (POTION_HOME temporal) y su propio
// Chromium, como smoke.spec.ts.
import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUNS = resolve(WEB_DIR, "../.potion/runs/5cf898c2-f151-43ef-aa9f-4e67059a8da0");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let httpUrl = "";
let token = "";
let logs = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-pair-"));
  writeFileSync(join(home, "config.yaml"), "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nminFreeMemoryMb: 0\nsearch:\n  autostart: false\n");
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

/** Pide un PIN de un solo uso al hub de prueba (pairing.info por WS con el token). */
async function fetchPairingPin(): Promise<string> {
  const ws = new WebSocket(`${httpUrl.replace("http://", "ws://")}/ws`);
  await new Promise<void>((ok, fail) => {
    ws.onopen = () => ok();
    ws.onerror = () => fail(new Error("no abre el ws de prueba"));
  });
  const next = (): Promise<any> =>
    new Promise((ok) => ws.addEventListener("message", (e) => ok(JSON.parse(String(e.data))), { once: true }));
  ws.send(JSON.stringify({ type: "hello", id: "h1", payload: { token } }));
  const welcome = await next();
  if (welcome.type !== "welcome") throw new Error(`hello rechazado: ${JSON.stringify(welcome)}`);
  ws.send(JSON.stringify({ type: "pairing.info", id: "p1", payload: {} }));
  const ack = await next();
  ws.close();
  const pin = ack?.payload?.result?.pin;
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw new Error(`pairing.info sin pin: ${JSON.stringify(ack)}`);
  return pin;
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("emparejar: pantalla, error, conexión, recarga, ?token=, PIN y diálogo", async ({ page }) => {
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
  await expect(page.getByTestId("pair_screen")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("pair_error")).toContainText("Token rejected", { timeout: 15000 });
  expect(page.url()).not.toContain("token=");

  // 7. PIN malo: error del hub tal cual, sigue la pantalla y no se guarda.
  await page.getByTestId("pair_input").fill("000000");
  await page.getByTestId("pair_button").click();
  await expect(page.getByTestId("pair_error")).toContainText("Invalid or expired PIN");
  await expect(page.getByTestId("pair_screen")).toBeVisible();
  await page.screenshot({ path: join(RUNS, "pair-pin-error.png") });

  // 8. PIN bueno: se cambia por el token (POST /pair) y conecta igual que el
  // token largo; la pantalla se esconde sin flash de app vacía.
  const pin = await fetchPairingPin();
  await page.getByTestId("pair_input").fill(pin);
  await page.getByTestId("pair_button").click();
  await expect(page.getByTestId("session_list")).toBeVisible();
  await expect(page.getByTestId("pair_screen")).toBeHidden();
  await expect(page.getByTestId("connection_status")).toBeHidden();
  await page.screenshot({ path: join(RUNS, "pair-pin-connected.png") });

  // 9. Ajustes → Hub → "Pair another device": enseña URL, PIN y cuenta atrás;
  // "New PIN" genera otro y "Done" cierra. Sin QR.
  await page.goto(`${httpUrl}/settings/hub`);
  await expect(page.getByTestId("settings_section_hub")).toBeVisible();
  await page.getByTestId("pair_device_button").click();
  await expect(page.getByTestId("pair_device_dialog")).toBeVisible();
  await expect(page.getByTestId("pair_device_url")).toContainText("ws://");
  const firstPin = (await page.getByTestId("pair_device_pin").innerText()).trim().replace(/\s/g, "");
  expect(firstPin).toMatch(/^\d{6}$/);
  await expect(page.getByTestId("pair_device_countdown")).toContainText("Expires in");
  await page.screenshot({ path: join(RUNS, "pair-device-dialog.png") });
  await page.getByTestId("pair_device_new_pin").click();
  await expect(async () => {
    const p = (await page.getByTestId("pair_device_pin").innerText()).trim().replace(/\s/g, "");
    expect(p).toMatch(/^\d{6}$/);
    expect(p).not.toBe(firstPin);
  }).toPass();
  await page.getByTestId("pair_device_close").click();
  await expect(page.getByTestId("pair_device_dialog")).toBeHidden();
});

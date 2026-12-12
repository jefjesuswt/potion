// Humo E2E (Web 0.3): la web servida por un hub de prueba hace hello con el
// token y la lista de sesiones sale vacía. No usa el navegador compartido del
// usuario: Playwright levanta su propio hub (POTION_HOME temporal) y su propio
// Chromium. Requiere `web/dist` construido (`bun run build`).
import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let wsUrl = "";
let httpUrl = "";
let token = "";
let logs = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-e2e-"));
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
        wsUrl = match[1]!;
        httpUrl = wsUrl.replace(/\/ws$/, "").replace("ws://", "http://");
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

test("humo: hello con token y lista de sesiones vacía", async ({ page }) => {
  await page.goto(`${httpUrl}/?token=${token}`);
  // El hello de la web funcionó: el banner de conexión desaparece…
  await expect(page.getByTestId("app_shell")).toBeVisible();
  await expect(page.getByTestId("session_list")).toBeVisible();
  await expect(page.getByTestId("connection_status")).toBeHidden();
  // …y el hub responde a sessions.list con la lista vacía.
  const sessions = await page.evaluate(
    async ({ url, tok }: { url: string; tok: string }) => {
      const ws = new WebSocket(url);
      await new Promise<void>((ok, fail) => {
        ws.onopen = () => ok();
        ws.onerror = () => fail(new Error("WS no abrió"));
      });
      const next = () =>
        new Promise<{ type: string; payload?: { replyTo?: string; result?: unknown; code?: string; message?: string } }>((ok) =>
          ws.onmessage = (e) => ok(JSON.parse(e.data as string)),
        );
      const waitFor = async (id: string) => {
        for (;;) {
          const m = await next();
          if ((m.type === "ack" || m.type === "error") && m.payload?.replyTo === id) return m;
        }
      };
      ws.send(JSON.stringify({ type: "hello", id: "e2e-hello", payload: { token: tok } }));
      const helloAck = await waitFor("e2e-hello");
      if (helloAck.type !== "ack") throw new Error(`hello sin ack: ${helloAck.payload?.code}`);
      ws.send(JSON.stringify({ type: "sessions.list", id: "e2e-list", payload: {} }));
      const ack = await waitFor("e2e-list");
      ws.close();
      if (ack.type !== "ack") throw new Error(`sessions.list sin ack: ${ack.type}`);
      return ack.payload?.result;
    },
    { url: wsUrl, tok: token },
  );
  expect(sessions).toEqual([]);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "smoke.png") });
});

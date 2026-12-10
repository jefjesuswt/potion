// E2E Web 1.1: chat + compositor + pie + modelo + avisos de agentes.
// Siembra en SQLite (personas por ficheros, sesiones y eventos por INSERT) y
// tarjetas por WS: sin runtime, sin cuelgues.
import { expect, test, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");

let home = "";
let proj = "";
let hubProc: ChildProcess | null = null;
let wsUrl = "";
let httpUrl = "";
let token = "";
let logs = "";
let seeded = false;
let cardShort = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-chat-e2e-"));
  proj = mkdtempSync(join(tmpdir(), "potion-web-chat-proj-"));
  writeFileSync(join(home, "config.yaml"), "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nsearch:\n  autostart: false\n");
  for (const [id, name, role, model] of [["ada", "Ada", "coordinador", "opus"], ["gum", "Gum", "worker", "haiku"]]) {
    const dir = join(home, "personas", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "persona.yaml"), `id: ${id}\nname: ${name}\nrole: ${role}\nmodel: ${model}\nruntime: claude\n`);
    writeFileSync(join(dir, "soul.md"), "Persona de prueba.\n");
  }
  hubProc = spawn("bun", ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  hubProc.stdout?.on("data", (c: Buffer) => (logs += c.toString()));
  hubProc.stderr?.on("data", (c: Buffer) => (logs += c.toString()));
  const deadline = Date.now() + 60_000;
  for (;;) {
    const match = /Potion hub escuchando en (ws:\/\/\S+)/.exec(logs);
    const tp = join(home, "token");
    if (match && existsSync(tp)) {
      const t = readFileSync(tp, "utf8").trim();
      if (t) {
        wsUrl = match[1]!;
        httpUrl = wsUrl.replace(/\/ws$/, "").replace("ws://", "http://");
        token = t;
        return;
      }
    }
    if (Date.now() > deadline) throw new Error(`Timeout esperando al hub.\n${logs}`);
    if (hubProc.exitCode !== null) throw new Error(`El hub murió.\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function stopTestHub(): void {
  hubProc?.kill("SIGTERM");
  hubProc = null;
  if (home) rmSync(home, { recursive: true, force: true });
  if (proj) rmSync(proj, { recursive: true, force: true });
  home = "";
  proj = "";
}

/** WS crudo contra el hub de prueba (hello + una petición). */
async function call(page: Page, type: string, payload: Record<string, unknown>): Promise<unknown> {
  return page.evaluate(
    async ({ url, tok, t, p }) => {
      const ws = new WebSocket(url);
      await new Promise<void>((ok, fail) => {
        ws.onopen = () => ok();
        ws.onerror = () => fail(new Error("WS no abrió"));
      });
      const next = () =>
        new Promise<{ type: string; payload?: { replyTo?: string; result?: unknown; message?: string } }>((ok) => {
          ws.onmessage = (e) => ok(JSON.parse(e.data as string));
        });
      const waitFor = async (id: string): Promise<unknown> => {
        for (;;) {
          const m = await next();
          if ((m.type === "ack" || m.type === "error") && m.payload?.replyTo === id) {
            if (m.type === "error") throw new Error(m.payload.message);
            return m.payload.result;
          }
        }
      };
      ws.send(JSON.stringify({ type: "hello", id: "h", payload: { token: tok } }));
      await waitFor("h");
      ws.send(JSON.stringify({ type: t, id: "c", payload: p }));
      const r = await waitFor("c");
      ws.close();
      return r;
    },
    { url: wsUrl, tok: token, t: type, p: payload },
  );
}

/** 4 avisos seguidos del mismo hilo → un grupo (estado 9); un veredicto (estado 5). */
async function ensureSeed(page: Page): Promise<void> {
  if (seeded) return;
  seeded = true;
  await page.goto(`${httpUrl}/?token=${token}`);
  const card = (await call(page, "card.create", { projectDir: proj, title: "Login validates the email", body: "fase 2" })) as { id: string };
  cardShort = card.id.replace(/-/g, "").slice(0, 8);
  const now = Date.now();
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const ins = (s: string) => {
    const r = spawnSync("sqlite3", [join(home, "hub.sqlite"), s], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`sqlite: ${r.stderr}`);
  };
  ins(
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ` +
      `('s-you-1','ada','persona','claude',NULL,${q(proj)},${q(proj)},'you','Ada · coordinar','running',NULL,NULL,'opus','medium','auto',${now - 9000},${now},0),` +
      `('s-gum-1','gum','persona','claude',NULL,${q(proj)},${q(proj)},'agent','Gum · encargo','idle',NULL,'s-you-1','haiku',NULL,'default',${now - 8000},${now - 8000},0),` +
      `('s-kai-1','gum','persona','claude',NULL,${q(proj)},${q(proj)},'agent','Gum · parada','stopped',NULL,'s-you-1','haiku',NULL,'default',${now - 8000},${now - 8000},0);`,
  );
  const ev = (sid: string, ts: number, e: object) => `('${sid}',${ts},${q(JSON.stringify(e))})`;
  ins(
    `INSERT INTO events (session_id, ts, event) VALUES ` +
      [
        ev("s-you-1", now - 8000, { kind: "user_message", text: "Haz la pantalla de login", mode: "steer" }),
        ev("s-you-1", now - 7000, {
          kind: "user_message",
          text: "«Gum · encargo» (s-gum-1) finished a turn: success.",
          mode: "queue",
          from: { kind: "potion", topic: "child_turn" },
        }),
        ev("s-you-1", now - 6000, { kind: "user_message", text: "Ya miré el plan.", mode: "queue", from: { kind: "agent", sessionId: "s-gum-1", personaId: "gum" } }),
        ev("s-you-1", now - 5000, { kind: "user_message", text: `Mira card:${card.id} y dime`, mode: "queue", from: { kind: "agent", sessionId: "s-gum-1", personaId: "gum" } }),
        ev("s-you-1", now - 4000, { kind: "user_message", text: `Sigo con card:${card.id}`, mode: "queue", from: { kind: "agent", sessionId: "s-gum-1", personaId: "gum" } }),
        ev("s-you-1", now - 3000, { kind: "user_message", text: "Tercer aviso del hilo", mode: "queue", from: { kind: "agent", sessionId: "s-gum-1", personaId: "gum" } }),
        ev("s-gum-1", now - 7500, { kind: "text", messageId: "m1", text: "El diff vale.\n\n```json\n{\"verdict\":\"FAIL\",\"reason\":\"El botón sigue activo.\"}\n```" }),
      ].join(",") +
      `;`,
  );
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("chat: cabecera viva, feed, compositor y pie", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/s-you-1?view=chat&token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("chat_header")).toContainText("Ada · coordinar");
  await expect(page.getByTestId("stop_session")).toBeVisible();
  await expect(page.getByTestId("agent_notice_group")).toContainText("4 avisos de agentes");
  // En línea (opt-in) el enlace card: pinta el chip que abre /card/:id.
  await expect(page.getByTestId(`card_link_${cardShort}`)).toHaveCount(0);
  await page.getByTestId("show_agent_messages").check();
  await expect(page.getByTestId(`card_link_${cardShort}`).first()).toBeVisible();
  await expect(page.getByTestId("composer")).toBeVisible();
  await expect(page.getByTestId("composer_attach")).toBeVisible();
  await expect(page.getByTestId("composer_mic")).toBeVisible();
  await expect(page.getByTestId("composer_footer")).toBeVisible();
  await expect(page.getByTestId("env_folder")).toContainText("potion-web-chat-proj-");
  await expect(page.getByTestId("model_menu")).toBeVisible();
  await expect(page.getByTestId("usage_ring")).toBeVisible();
  await page.screenshot({ path: join(WEB_DIR, "test-results", "chat-desktop.png") });
});

test("chat: hilo con veredicto y móvil 390px", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/s-gum-1?view=chat&token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("verdict_card")).toBeVisible({ timeout: 15000 });
  // idle es viva: stop visible. En stopped/error no existe (chat.md estado 1).
  await expect(page.getByTestId("stop_session")).toBeVisible();
  await page.goto(`${httpUrl}/session/s-kai-1?view=chat&token=${token}`);
  await expect(page.getByTestId("stop_session")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("composer_footer")).toBeVisible();
  await page.screenshot({ path: join(WEB_DIR, "test-results", "chat-mobile.png"), fullPage: true });
});

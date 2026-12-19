// E2E Web 1.1: chat + compositor + pie + modelo + avisos de agentes.
// Siembra en SQLite (personas por ficheros, sesiones y eventos por INSERT) y
// tarjetas por WS: sin runtime, sin cuelgues.
import { expect, test, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const shot = (name: string): string => join(WEB_DIR, "test-results", name);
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
  spawnSync("git", ["init", "-q", "-b", "main", proj]);
  spawnSync("git", ["-C", proj, "-c", "user.name=T", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"]);
  writeFileSync(join(home, "config.yaml"), "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nminFreeMemoryMb: 0\nsearch:\n  autostart: false\n");
  for (const [id, name, role, model] of [["ada", "Ada", "coordinador", "opus"], ["gum", "Gum", "worker", "haiku"]]) {
    const dir = join(home, "personas", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "persona.yaml"), `id: ${id}\nname: ${name}\nrole: ${role}\nmodel: ${model}\nruntime: claude\n`);
    writeFileSync(join(dir, "soul.md"), "Persona de prueba.\n");
  }
  hubProc = spawn("bun", ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist"), POTION_LOOSE: "off" },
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
  // El perfil del navegador puede seguir abierto: no tumba la suite.
  try {
    if (home) rmSync(home, { recursive: true, force: true });
  } catch { /* reintento del SO al soltar el perfil */ }
  try {
    if (proj) rmSync(proj, { recursive: true, force: true });
  } catch { /* igual que arriba */ }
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

function sql(s: string): void {
  const r = spawnSync("sqlite3", [join(home, "hub.sqlite"), s], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`sqlite: ${r.stderr}`);
}

const QUEUED_SID = "77777777-7777-4777-8777-777777777777";
const STOPPED_SID = "88888888-8888-4888-8888-888888888888";

/** 4 avisos seguidos del mismo hilo → un grupo (estado 9); un veredicto (estado 5). */
async function ensureSeed(page: Page): Promise<void> {
  if (seeded) return;
  seeded = true;
  await page.goto(`${httpUrl}/?token=${token}`);
  const card = (await call(page, "card.create", { projectDir: proj, title: "Login validates the email", body: "fase 2" })) as { id: string };
  cardShort = card.id.replace(/-/g, "").slice(0, 8);
  // Slash commands for the composer menu (project command and skill).
  mkdirSync(join(proj, ".claude", "commands"), { recursive: true });
  writeFileSync(join(proj, ".claude", "commands", "design.md"), "---\ndescription: Design a screen\n---\n\nDesign the screen.\n");
  mkdirSync(join(proj, ".claude", "skills", "caveman"), { recursive: true });
  writeFileSync(join(proj, ".claude", "skills", "caveman", "SKILL.md"), "---\nname: caveman\ndescription: Talk short\n---\n\nTalk short.\n");
  mkdirSync(join(proj, ".opencode", "command"), { recursive: true });
  writeFileSync(join(proj, ".opencode", "command", "deploy.md"), "---\ndescription: Deploy opencode\n---\n\nDeploy.\n");
  const now = Date.now();
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const ins = sql;
  ins(
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ` +
      `('11111111-1111-4111-8111-111111111111','ada','persona','claude',NULL,${q(proj)},${q(proj)},'you','Ada · coordinar','running',NULL,NULL,'opus','medium','auto',${now - 9000},${now},0),` +
      `('22222222-2222-4222-8222-222222222222','gum','persona','claude',NULL,${q(proj)},${q(proj)},'agent','Gum · encargo','idle',NULL,'11111111-1111-4111-8111-111111111111','haiku',NULL,'default',${now - 8000},${now - 8000},0),` +
      `('33333333-3333-4333-8333-333333333333','gum','persona','claude',NULL,${q(proj)},${q(proj)},'you','Gum · parada','stopped',NULL,NULL,'haiku',NULL,'default',${now - 8000},${now - 8000},0),` +
      `('44444444-4444-4444-8444-444444444444','ada','persona','claude',NULL,'',NULL,'you','Ada sin carpeta','running',NULL,NULL,'opus','medium','auto',${now - 7000},${now - 7000},0),` +
      `('55555555-5555-4555-8555-555555555555','ada','persona','claude','n-off',${q(proj)},${q(proj)},'you','Ada en nodo caído','running',NULL,NULL,'opus','medium','auto',${now - 6000},${now - 6000},0),` +
      `('66666666-6666-4666-8666-666666666666','ada','persona','opencode',NULL,${q(proj)},${q(proj)},'you','Ada · opencode','running',NULL,NULL,'opus','medium','auto',${now - 5500},${now - 5500},0),` +
      `('${QUEUED_SID}','ada','persona','claude',NULL,${q(proj)},${q(proj)},'you','Ada · queued','running',NULL,NULL,'opus','medium','auto',${now - 5000},${now - 5000},0),` +
      `('${STOPPED_SID}','ada','persona','claude',NULL,${q(proj)},${q(proj)},'you','Ada · stopped mid-turn','stopped',NULL,NULL,'opus','medium','auto',${now - 4500},${now - 4500},0);`,
  );
  ins(`INSERT INTO nodes (id, name, token_hash, created_at, last_seen_at, version, runtimes_json) VALUES ('n-off','laptop','x',${now - 5000},NULL,NULL,'[]');`);
  const ev = (sid: string, ts: number, e: object) => `('${sid}',${ts},${q(JSON.stringify(e))})`;
  ins(
    `INSERT INTO events (session_id, ts, event) VALUES ` +
      [
        ev("11111111-1111-4111-8111-111111111111", now - 8000, { kind: "user_message", text: "Haz la pantalla de login", mode: "steer" }),
        ev("11111111-1111-4111-8111-111111111111", now - 7000, {
          kind: "user_message",
          text: "«Gum · encargo» (22222222-2222-4222-8222-222222222222) finished a turn: success.",
          mode: "queue",
          from: { kind: "potion", topic: "child_turn" },
        }),
        ev("11111111-1111-4111-8111-111111111111", now - 6000, { kind: "user_message", text: "Ya miré el plan.", mode: "queue", from: { kind: "agent", sessionId: "22222222-2222-4222-8222-222222222222", personaId: "gum" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 5000, { kind: "user_message", text: `Mira card:${card.id} y dime`, mode: "queue", from: { kind: "agent", sessionId: "22222222-2222-4222-8222-222222222222", personaId: "gum" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 4000, { kind: "user_message", text: `Sigo con card:${card.id}`, mode: "queue", from: { kind: "agent", sessionId: "22222222-2222-4222-8222-222222222222", personaId: "gum" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 3000, { kind: "user_message", text: "Tercer aviso del hilo", mode: "queue", from: { kind: "agent", sessionId: "22222222-2222-4222-8222-222222222222", personaId: "gum" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 2900, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "lista la carpeta", input: { cmd: "ls" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 2800, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "2 líneas", output: "a.txt\nb.txt\n" }),
        // Llamadas en paralelo: el resultado de la primera llega con la segunda en medio.
        ev("11111111-1111-4111-8111-111111111111", now - 2700, { kind: "tool_use", toolUseId: "tP1", name: "bash", summary: "primera", input: { cmd: "a" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 2600, { kind: "tool_use", toolUseId: "tP2", name: "read", summary: "segunda", input: { path: "b" } }),
        ev("11111111-1111-4111-8111-111111111111", now - 2500, { kind: "tool_result", toolUseId: "tP1", isError: false, summary: "salida", output: "salida P1\n" }),
        ev("22222222-2222-4222-8222-222222222222", now - 7500, { kind: "text", messageId: "m1", text: "Ya miré el plan: faltan los criterios." }),
        // Mensaje en cola: llega con una herramienta en curso (task 57b0c70b).
        ev(QUEUED_SID, now - 5000, { kind: "user_message", text: "Make the login screen", mode: "steer" }),
        ev(QUEUED_SID, now - 4900, { kind: "text", messageId: "q1", text: "Looking at the current form first." }),
        ev(QUEUED_SID, now - 4800, { kind: "tool_use", toolUseId: "tq", name: "bash", summary: "npm test", input: { cmd: "npm test" } }),
        ev(QUEUED_SID, now - 4700, { kind: "user_message", text: "Also validate the email field", mode: "steer", duringTurn: true }),
        // Parada a mitad de turno: sin turn_end (la cola no debe quedarse abierta al reanudar).
        ev(STOPPED_SID, now - 4500, { kind: "user_message", text: "Run the full suite", mode: "steer" }),
        ev(STOPPED_SID, now - 4400, { kind: "tool_use", toolUseId: "ts", name: "bash", summary: "npm test", input: { cmd: "npm test" } }),
        ev("44444444-4444-4444-8444-444444444444", now - 6000, { kind: "user_message", text: `Mira card:${card.id} sin proyecto`, mode: "steer" }),
        ev("44444444-4444-4444-8444-444444444444", now - 5900, { kind: "user_message", text: "/compact", mode: "steer", command: "compact" }),
        ev("11111111-1111-4111-8111-111111111111", now - 7400, { kind: "text", messageId: "m2", text: "El diff vale.\n\n```json\n{\"verdict\":\"FAIL\",\"reason\":\"El botón sigue activo.\"}\n```" }),
        ...Array.from({ length: 30 }, (_, n) =>
          ev("11111111-1111-4111-8111-111111111111", now - 2000 + n, { kind: "text", messageId: `fill${n}`, text: `Relleno ${n}: línea para que el feed desborde y salga jump to latest.` }),
        ),
      ].join(",") +
      `;`,
  );
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("chat: cabecera viva, feed, compositor y pie", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("chat_header")).toContainText("Working");
  await expect(page.getByTestId("stop_session")).toBeVisible();
  // Primer test con el hub frío: el historial tarda más; mismo timeout que el resto del archivo.
  await expect(page.getByTestId("agent_notice_group")).toContainText("Gum replied", { timeout: 15000 });
  await expect(page.getByTestId("agent_notice_group")).toContainText("4 updates", { timeout: 15000 });
  // En línea (opt-in) el enlace card: pinta el chip que abre /card/:id.
  await expect(page.getByTestId(`card_link_${cardShort}`)).toHaveCount(0);
  // En un chat propio no hay «⋯»: el ajuste vive solo en Settings → Chat y cambia el chat.
  await expect(page.getByTestId("open_agent_btn")).toBeVisible();
  await expect(page.getByTestId("chat_more")).toHaveCount(0);
  await page.goto(`${httpUrl}/settings/chat`);
  await page.getByTestId("show_agent_messages").click();
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111`);
  await expect(page.getByTestId(`card_link_${cardShort}`).first()).toBeVisible();
  // El chip lleva el color del estado (backlog → neutral; el mapeo completo está unit-testeado).
  await expect(page.getByTestId(`card_link_${cardShort}`).first()).toHaveAttribute("data-tone", "neutral");
  await expect(page.getByTestId("composer")).toBeVisible();
  await expect(page.getByTestId("composer_attach")).toBeVisible();
  await expect(page.getByTestId("composer_mic")).toBeVisible();
  await expect(page.getByTestId("composer_footer")).toBeVisible();
  await expect(page.getByTestId("env_folder")).toContainText("potion-web-chat-proj-");
  await expect(page.getByTestId("model_menu")).toBeVisible();
  await expect(page.getByTestId("usage_ring")).toBeVisible();
  await page.screenshot({ path: join(WEB_DIR, "test-results", "chat-desktop.png") });
});

test("chat: command menu opens mid-message, filters and inserts in place", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer_text")).toBeVisible({ timeout: 15000 });
  const box = page.getByTestId("composer_text");
  // At the start of the message builtins are offered too.
  await box.fill("/co");
  await expect(page.getByTestId("command_suggestions")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("command_suggestion_compact")).toContainText("Integrated");
  // Mid-message: filtered by the token after the slash, no builtins, keep the sentence.
  await box.fill("Please /des");
  await expect(page.getByTestId("command_suggestions")).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId("command_suggestion_design")).toContainText("Design a screen");
  await expect(page.getByTestId("command_suggestion_design")).toContainText("Project");
  await expect(page.getByTestId("command_suggestion_compact")).toHaveCount(0);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "command-menu-mid-message.png") });
  await box.press("Tab");
  await expect(box).toHaveValue("Please /design ");
  // A builtin at the start with arguments after is offered when the caret stays on the slash token.
  await box.fill(" focus on tests");
  await box.press("Home");
  await box.type("/comp");
  await expect(page.getByTestId("command_suggestion_compact")).toBeVisible({ timeout: 10000 });
  await box.press("Tab");
  await expect(box).toHaveValue("/compact focus on tests");
  // URLs and paths never open the menu.
  await box.fill("http://example.com/a");
  await expect(page.getByTestId("command_suggestions")).toHaveCount(0);
  await box.fill("look at a/b");
  await expect(page.getByTestId("command_suggestions")).toHaveCount(0);
  // Escape closes it.
  await box.fill("Please /ca");
  await expect(page.getByTestId("command_suggestion_caveman")).toBeVisible({ timeout: 10000 });
  await box.press("Escape");
  await expect(page.getByTestId("command_suggestions")).toHaveCount(0);
});

test("chat: a non-Claude runtime only offers commands at the start", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/66666666-6666-4666-8666-666666666666?token=${token}`);
  await expect(page.getByTestId("composer_text")).toBeVisible({ timeout: 15000 });
  const box = page.getByTestId("composer_text");
  await box.fill("Please /de");
  await expect(page.getByTestId("command_suggestions")).toHaveCount(0);
  await box.fill("/de");
  await expect(page.getByTestId("command_suggestion_deploy")).toBeVisible({ timeout: 10000 });
});

test("chat: history command renders as a system command line", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/44444444-4444-4444-8444-444444444444?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("command_line")).toContainText("Ran /compact");
  await expect(page.getByTestId("user_message").filter({ hasText: "/compact" })).toHaveCount(0);
});

test("chat: hilo de agente abre el thread y el veredicto sale en el chat propio", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  // El veredicto del propio chat sale como tarjeta (estado 5).
  await expect(page.getByTestId("verdict_card")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("verdict_chip")).toContainText("FAIL");
  // El aviso abre el hilo agente↔agente (ThreadView de la 1.3 intacto).
  // Clic nativo: el de PW hace scroll-into-view y pelea con el auto-scroll
  // del feed; el handler de React es lo que se prueba aquí.
  await page.evaluate(() => {
    (document.querySelector('[data-testid="agent_notice_group"] button') as HTMLElement | null)?.click();
  });
  await expect(page).toHaveURL(/\/session\/22222222-2222-4222-8222-222222222222/);
  await expect(page.getByTestId("thread_view")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("thread_view")).toContainText("Ya miré el plan");
  await expect(page.getByTestId("stop_session")).toHaveCount(0);
});

test("chat: parada sin stop y móvil 390px", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/33333333-3333-4333-8333-333333333333?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  // Stopped: sin stop_session (chat.md estado 1), pie visible aunque deshabilitado.
  await expect(page.getByTestId("stop_session")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId("composer_footer")).toBeVisible();
  await page.screenshot({ path: join(WEB_DIR, "test-results", "chat-mobile.png"), fullPage: true });
  // Parada se ve como un chat normal (chat.md estado 21): sin «Stopped» en la
  // cabecera, sin nota sobre el compositor y con el texto de ayuda normal.
  await expect(page.getByTestId("chat_state")).toHaveCount(0);
  await expect(page.getByTestId("session_stopped_note")).toHaveCount(0);
  await expect(page.getByTestId("composer_text")).toHaveAttribute("placeholder", "Message Gum…");
});

test("chat: tool calls agrupadas con nombre y resumen", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  // Tres seguidas se pliegan en un desplegable «Ran 3 tools» (J3, como Claude Code).
  const group = page.getByTestId("tool_group").first();
  await expect(group).toContainText("Ran 3 tools · bash, read");
  await group.locator("summary").first().click();
  const tool = page.getByTestId("tool_call").first();
  await expect(tool).toBeVisible();
  await expect(tool.getByTestId("tool_call_icon")).toHaveAttribute("data-kind", "terminal");
  await expect(page.getByTestId("chat_feed")).not.toContainText('{"');
  await expect(tool.getByTestId("tool_call_name")).toContainText("bash");
  await expect(tool.getByTestId("tool_call_summary")).toContainText("lista la carpeta");
  await expect(tool.getByTestId("tool_call_input")).toContainText("cmd: ls");
  await expect(tool.getByTestId("tool_call_output")).toBeHidden();
  await tool.click();
  await expect(tool.getByTestId("tool_call_output")).toBeVisible();
});

test("chat: tool calls en paralelo pliegan cada resultado con su llamada", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("tool_group").first().locator("summary").first().click();
  const first = page.getByTestId("tool_call").filter({ hasText: "primera" });
  await expect(first).toBeVisible();
  await expect(first.getByTestId("tool_call_output")).toContainText("salida P1");
  const second = page.getByTestId("tool_call").filter({ hasText: "segunda" });
  await expect(second).toBeVisible();
  await expect(second.getByTestId("tool_call_input")).toContainText("path: b");
  await expect(second.getByTestId("tool_call_output")).toHaveCount(0);
});

test("chat: nodo caído enseña el aviso y apaga el compositor", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/55555555-5555-4555-8555-555555555555?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("session_detail")).toContainText("offline");
  await expect(page.getByTestId("composer_offline_notice")).toContainText("laptop is offline");
  await expect(page.getByTestId("composer_text")).toHaveCount(0);
});

test("chat: jump to latest al subir", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("chat_feed")).toBeVisible({ timeout: 15000 });
  // Espera al historial completo (los 30 de relleno): sin desborde no hay botón.
  await expect(page.getByTestId("chat_feed")).toContainText("Relleno 29");
  await expect(page.getByTestId("jump_to_latest")).toHaveCount(0);
  await page.evaluate(() => {
    document.querySelector('[data-testid="chat_feed"]')?.scrollTo({ top: 0 });
  });
  await expect(page.getByTestId("jump_to_latest")).toBeVisible();
  await page.getByTestId("jump_to_latest").click();
  await expect(page.getByTestId("jump_to_latest")).toHaveCount(0);
});

test("chat: nueva sesión con carpeta", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/no-existe?token=${token}`);
  // La tienda carga sesiones y personas al montar: espera a una de las dos.
  await expect(page.getByTestId("session_detail").or(page.getByTestId("new_chat"))).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("new_chat")).toContainText("What are we working on?", { timeout: 15000 });
  // Como NewChatScreen de Compose (chat.md estado 4): cabecera con la persona,
  // carpetas con nombre corto y ruta, «No environment», explorar y el compositor.
  await expect(page.getByTestId("new_chat_header")).toContainText("Ada");
  await expect(page.getByTestId("new_chat_header")).toContainText("New session");
  await expect(page.getByTestId("new_chat_folder").first()).toBeVisible();
  await expect(page.getByTestId("new_chat_folder").first()).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("new_chat_no_env")).toContainText("No environment");
  await expect(page.getByTestId("new_chat_browse_folder")).toContainText("Browse folders…");
  await expect(page.getByTestId("composer_text")).toHaveAttribute("placeholder", "Message Ada…");
  await expect(page.locator("textarea.new-chat__text, select")).toHaveCount(0);
});

test("chat: nueva sesión envía la carpeta elegida al arrancar", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/no-existe?token=${token}`);
  await expect(page.getByTestId("session_detail").or(page.getByTestId("new_chat"))).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("new_chat")).toContainText("What are we working on?", { timeout: 15000 });
  // La primera carpeta (recientes) va elegida: el start lleva su projectDir.
  await page.getByTestId("composer_text").fill("hola proyecto");
  await page.getByTestId("composer_send").click();
  await expect(page).toHaveURL(/\/session\//);
  // El detalle abre directo (la tienda se siembra con la creada) y enseña
  // la carpeta elegida: prueba de que el start llevó el projectDir.
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("session_detail")).toContainText("potion-web-chat-proj-");
});

test("chat: nueva sesión, flujo completo explorando carpetas", async ({ page }) => {
  await ensureSeed(page);
  // Una carpeta nueva que no es reciente: se llega a ella con el explorador.
  const fresh = join(proj, "fresh-app");
  mkdirSync(join(fresh, "src"), { recursive: true });
  await page.goto(`${httpUrl}/session/new?persona=gum&token=${token}`);
  await expect(page.getByTestId("new_chat")).toContainText("What are we working on?", { timeout: 15000 });
  await expect(page.getByTestId("new_chat_header")).toContainText("Gum");
  await page.getByTestId("new_chat_browse_folder").click();
  await expect(page.getByTestId("new_chat_browse")).toBeVisible();
  // Abre en la carpeta elegida (el proyecto reciente). Migas: sube a la de
  // arriba y vuelve a entrar en el proyecto (fila con su píldora «git»).
  await expect(page.getByTestId(`crumb:${proj}`)).toBeVisible();
  await page.getByTestId(`crumb:${dirname(proj)}`).click();
  const projRow = page.getByTestId("new_chat_browse_entry").filter({ hasText: basename(proj) });
  await expect(projRow).toContainText("git");
  await projRow.click();
  await expect(page.getByTestId("new_chat_browse_entry").filter({ hasText: "fresh-app" })).toBeVisible();
  await page.getByTestId("new_chat_browse_entry").filter({ hasText: "fresh-app" }).click();
  await expect(page.getByTestId(`crumb:${fresh}`)).toBeVisible();
  await page.getByTestId("new_chat_browse_use").click();
  await expect(page.getByTestId("new_chat_browse")).toHaveCount(0);
  // La elegida va la primera y marcada, con su ruta debajo.
  const first = page.getByTestId("new_chat_folder").first();
  await expect(first).toContainText("fresh-app");
  await expect(first).toHaveAttribute("aria-selected", "true");
  // «No environment» y volver a la carpeta: solo una marcada.
  await page.getByTestId("new_chat_no_env").click();
  await expect(page.getByTestId("new_chat_no_env")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator('[data-testid="new_chat_folder"][aria-selected="true"]')).toHaveCount(0);
  await first.click();
  await page.getByTestId("composer_text").fill("hola carpeta nueva");
  await page.getByTestId("composer_text").press("Enter");
  await expect(page).toHaveURL(/\/session\/(?!new)/, { timeout: 15000 });
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  // El pie enseña el repo (fresh-app vive dentro): la carpeta exacta se mira en el hub.
  const id = /\/session\/([^/?]+)/.exec(page.url())![1];
  const all = (await call(page, "sessions.list", {})) as Array<{ id: string; projectDir: string }>;
  expect(all.find((x) => x.id === id)?.projectDir).toBe(fresh);
});

test("chat: nueva sesión sin environment", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/new?persona=gum&token=${token}`);
  await expect(page.getByTestId("new_chat")).toContainText("What are we working on?", { timeout: 15000 });
  await page.getByTestId("new_chat_no_env").click();
  await page.getByTestId("composer_text").fill("solo charlar");
  await page.getByTestId("composer_send").click();
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("session_detail")).toContainText("No environment");
});

test("chat: sesión sin proyecto no enlaza sin filtro", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/44444444-4444-4444-8444-444444444444?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("session_detail")).toContainText("No environment");
  // Estado 9: sin proyecto seleccionado en el filtro, el card: queda en texto.
  await expect(page.getByTestId("chat_feed")).toContainText("sin proyecto");
  await expect(page.getByTestId(`card_link_${cardShort}`)).toHaveCount(0);
});

test("chat: sesión sin proyecto enlaza con el filtro elegido", async ({ page }) => {
  await ensureSeed(page);
  // Estado 9: el filtro elegido resuelve el proyecto del card:.
  await page.addInitScript((p) => window.localStorage.setItem("potion_env", p), proj);
  await page.goto(`${httpUrl}/session/44444444-4444-4444-8444-444444444444?token=${token}`);
  await expect(page.getByTestId("session_detail")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId(`card_link_${cardShort}`).first()).toBeVisible();
});

test("chat: menú de modelos abre en el elegido y pie completo", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("model_menu")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("model_menu_popup")).toHaveCount(0);
  await page.getByTestId("model_menu").click();
  await expect(page.getByTestId("model_menu_popup")).toBeVisible();
  await expect(page.getByTestId("effort_row")).toContainText("Medium");
  await expect(page.getByTestId("model_option_chosen")).toBeVisible();
  // Pie: entorno, modo y uso a la derecha sin recorte.
  await expect(page.getByTestId("env_branch")).toContainText("main");
  await expect(page.getByTestId("mode_select")).toBeVisible();
  await expect(page.getByTestId("usage_ring")).toContainText("%");
});

test("chat: adjuntar archivo y aviso de tipo no admitido", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  await page.setInputFiles("input[type=file]", { name: "nota.md", mimeType: "text/markdown", buffer: Buffer.from("# hola\n") });
  await expect(page.getByTestId("composer_attachment_0")).toContainText("nota.md");
  await page.setInputFiles("input[type=file]", { name: "p.zip", mimeType: "application/zip", buffer: Buffer.from("PK") });
  await expect(page.getByTestId("attach_unsupported")).toBeVisible();
});

test("chat: el borrador (texto e imagen) sigue al cambiar de chat y recargar; se limpia al enviar", async ({ page }) => {
  await ensureSeed(page);
  const ada = `${httpUrl}/session/11111111-1111-4111-8111-111111111111`;
  await page.goto(`${ada}?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByTestId("composer_text").fill("half a thought about the login");
  await page.setInputFiles("input[type=file]", { name: "shot.png", mimeType: "image/png", buffer: png });
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("aria-label", "shot.png");
  await page.screenshot({ path: shot("draft-1-escrito.png") });

  // Otro chat: su compositor está vacío.
  await page.goto(`${httpUrl}/session/33333333-3333-4333-8333-333333333333`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("composer_text")).toHaveValue("");
  await expect(page.getByTestId("composer_files")).toHaveCount(0);
  await page.screenshot({ path: shot("draft-2-otro-chat.png") });

  // Vuelve sin recargar (navegación de la app) y después recargando.
  await page.goBack();
  await expect(page.getByTestId("composer_text")).toHaveValue("half a thought about the login", { timeout: 15000 });
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("aria-label", "shot.png");
  await page.reload();
  await expect(page.getByTestId("composer_text")).toHaveValue("half a thought about the login", { timeout: 15000 });
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("aria-label", "shot.png");
  // pie-del-compositor.md 13: tras recargar se ve la imagen, no solo el cuadro.
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  await page.screenshot({ path: shot("draft-3-vuelta.png") });

  // Al enviar se limpia y no vuelve.
  await page.getByTestId("composer_send").click();
  await expect(page.getByTestId("composer_text")).toHaveValue("");
  await page.reload();
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("composer_text")).toHaveValue("");
  await expect(page.getByTestId("composer_files")).toHaveCount(0);
  await page.screenshot({ path: shot("draft-4-enviado.png") });
});

test("chat: un adjunto del borrador que no se puede restaurar se avisa", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/?token=${token}`);
  await page.evaluate(() =>
    window.localStorage.setItem(
      "potion_draft_33333333-3333-4333-8333-333333333333",
      JSON.stringify({ text: "kept", files: [{ id: "x", name: "broken" }] }),
    ),
  );
  await page.goto(`${httpUrl}/session/33333333-3333-4333-8333-333333333333`);
  await expect(page.getByTestId("composer_text")).toHaveValue("kept", { timeout: 15000 });
  await expect(page.getByTestId("draft_attachment_lost")).toHaveText("1 attachment couldn't be restored");
  await page.screenshot({ path: shot("draft-5-adjunto-perdido.png") });
});

test("chat: una foto adjunta se ve como miniatura en el compositor y en el mensaje, y se abre a pantalla completa", async ({ page }) => {
  await ensureSeed(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  const photo = readFileSync(join(WEB_DIR, "e2e", "visual", "fixtures", "sunset.jpg"));
  await page.setInputFiles("input[type=file]", [
    { name: "sunset.jpg", mimeType: "image/jpeg", buffer: photo },
    { name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# notes\n") },
  ]);
  // Compositor: la foto en miniatura (cargada) con su ✕; el texto sigue como chip.
  const thumb = page.getByTestId("composer_attachment_0_thumb");
  await expect(thumb).toHaveAttribute("aria-label", "sunset.jpg", { timeout: 15000 });
  await expect(thumb).toHaveAttribute("data-loaded", "true");
  await expect(page.getByTestId("composer_attachment_0_remove")).toBeVisible();
  await expect(page.getByTestId("composer_attachment_1_chip")).toContainText("notes.md");
  await page.getByTestId("composer_text").fill("look at this sky");
  await page.screenshot({ path: shot("attach-1-compositor.png") });

  // Enviado: miniatura en tu mensaje, encima de la burbuja.
  await page.getByTestId("composer_send").click();
  const sent = page.getByTestId("message_attachment_0_thumb").last();
  await expect(sent).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  await expect(page.getByTestId("message_attachment_1").last()).toContainText("notes.md");
  await expect(page.getByTestId("user_message").last()).toContainText("look at this sky");
  await expect(page.getByTestId("runtime_error").last()).toBeVisible();
  await expect(sent).toHaveAttribute("data-loaded", "true");
  await page.screenshot({ path: shot("attach-2-enviado.png") });

  // Tocarla la abre en el visor a pantalla completa; ✕ lo cierra.
  await page.getByTestId("message_attachment_0").last().click();
  await expect(page.getByTestId("attachment_viewer")).toBeVisible();
  await expect(page.getByTestId("evidence_image")).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: shot("attach-3-visor.png") });
  await page.getByTestId("attachment_viewer").getByTestId("kit_sheet_close").click();
  await expect(page.getByTestId("attachment_viewer")).toHaveCount(0);

  // Tras recargar (historial del hub) la miniatura sigue; en oscuro, móvil y tableta.
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?theme=dark`);
  await expect(page.getByTestId("message_attachment_0_thumb").last()).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  await page.setInputFiles("input[type=file]", { name: "sunset.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(thumb).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  await page.screenshot({ path: shot("attach-4-oscuro-movil.png") });
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(thumb).toHaveAttribute("data-loaded", "true");
  await page.screenshot({ path: shot("attach-5-oscuro-tableta.png") });
  // La ✕ la quita del borrador.
  await page.getByTestId("composer_attachment_0_remove").click();
  await expect(page.getByTestId("composer_files")).toHaveCount(0);
});

test("chat: un mensaje con solo una foto no lleva burbuja vacía", async ({ page }) => {
  await ensureSeed(page);
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  const photo = readFileSync(join(WEB_DIR, "e2e", "visual", "fixtures", "sunset.jpg"));
  await page.setInputFiles("input[type=file]", { name: "only.jpg", mimeType: "image/jpeg", buffer: photo });
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  await page.getByTestId("composer_send").click();
  // chat.md 24: sale la miniatura y ninguna burbuja nueva (el hub guarda « » como texto).
  const mine = page.locator(".msg-me").last();
  await expect(mine.getByTestId("message_attachment_0_thumb")).toHaveAttribute("aria-label", "only.jpg", { timeout: 15000 });
  await expect(mine.getByTestId("user_message")).toHaveCount(0);
  await page.reload();
  await expect(mine.getByTestId("message_attachment_0_thumb")).toHaveAttribute("aria-label", "only.jpg", { timeout: 15000 });
  await expect(mine.getByTestId("user_message")).toHaveCount(0);
  await page.screenshot({ path: shot("attach-6-solo-foto.png") });
});

test("chat: tras reiniciar el hub (firma nueva) la miniatura y el visor piden otro enlace", async ({ page }) => {
  await ensureSeed(page);
  await page.setViewportSize({ width: 412, height: 915 });
  // Sin caché HTTP: así el enlace guardado en la web llega de verdad al hub.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  const photo = readFileSync(join(WEB_DIR, "e2e", "visual", "fixtures", "sunset.jpg"));
  await page.setInputFiles("input[type=file]", { name: "restart.jpg", mimeType: "image/jpeg", buffer: photo });
  await page.getByTestId("composer_text").fill("before the restart");
  await page.getByTestId("composer_send").click();
  const thumb = page.getByTestId("message_attachment_0_thumb").last();
  await expect(thumb).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  // Un reinicio cambia el secreto: los enlaces que la web ya tenía dan 403.
  const issued = new Set<string>();
  const stale = new Set<string>();
  await page.route(/\/attachments\?/, async (r) => {
    const url = r.request().url();
    if (stale.has(url)) return r.fulfill({ status: 403, body: "Invalid signature." });
    issued.add(url);
    return r.continue();
  });
  const src = await thumb.locator("img").getAttribute("src");
  stale.add(new URL(src!, httpUrl).href);
  // Volver al chat monta otra vez el mensaje con el enlace guardado: debe pedir otro y verse.
  await goInApp(page, "/session/33333333-3333-4333-8333-333333333333");
  await expect(page.getByTestId("composer_text")).toHaveValue("", { timeout: 15000 });
  await goInApp(page, "/session/11111111-1111-4111-8111-111111111111");
  await expect(thumb).toHaveAttribute("data-loaded", "true", { timeout: 15000 });
  expect([...issued].some((u) => !stale.has(u))).toBe(true);
  // El visor abre con el enlace guardado; si ya no vale, pide otro sin enseñar el error.
  for (const u of issued) stale.add(u);
  await page.getByTestId("message_attachment_0").last().click();
  await expect(page.getByTestId("evidence_image")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("evidence_error")).toHaveCount(0);
});

/** Navegación dentro de la app (sin recargar): las subidas en vuelo siguen. */
async function goInApp(page: Page, path: string): Promise<void> {
  await page.evaluate((p) => {
    window.history.pushState({}, "", p);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

test("chat: una subida que acaba tras salir y volver al chat no se pierde", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  let release: () => void = () => {};
  const held = new Promise<void>((ok) => (release = ok));
  await page.route("**/attachments", async (r) => {
    await held;
    await r.continue();
  });
  await page.getByTestId("composer_text").fill("slow photo");
  await page.setInputFiles("input[type=file]", { name: "slow.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgo=", "base64") });
  await goInApp(page, "/session/33333333-3333-4333-8333-333333333333");
  await expect(page.getByTestId("composer_text")).toHaveValue("", { timeout: 15000 });
  await goInApp(page, "/session/11111111-1111-4111-8111-111111111111");
  await expect(page.getByTestId("composer_text")).toHaveValue("slow photo", { timeout: 15000 });
  release();
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("aria-label", "slow.png", { timeout: 15000 });
  await page.getByTestId("composer_text").press("End");
  await page.getByTestId("composer_text").pressSequentially("!");
  await page.reload();
  await expect(page.getByTestId("composer_text")).toHaveValue("slow photo!", { timeout: 15000 });
  await expect(page.getByTestId("composer_attachment_0_thumb")).toHaveAttribute("aria-label", "slow.png");
  await page.screenshot({ path: shot("draft-6-subida-lenta.png") });
});

test("chat: el borrador de un chat nuevo sigue al salir y volver", async ({ page }) => {
  await ensureSeed(page);
  await page.goto(`${httpUrl}/session/new?persona=gum&token=${token}`);
  await expect(page.getByTestId("composer_text")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("composer_text").fill("idea for a new chat");
  await page.goto(`${httpUrl}/session/33333333-3333-4333-8333-333333333333`);
  await expect(page.getByTestId("composer_text")).toHaveValue("", { timeout: 15000 });
  await page.goto(`${httpUrl}/session/new?persona=gum`);
  await expect(page.getByTestId("composer_text")).toHaveValue("idea for a new chat", { timeout: 15000 });
  await page.screenshot({ path: shot("draft-7-chat-nuevo.png") });
});

test("chat: sin almacenamiento el compositor avisa de que el borrador no se guarda", async ({ page }) => {
  await ensureSeed(page);
  await page.addInitScript(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k.startsWith("potion_draft_")) throw new DOMException("full", "QuotaExceededError");
      return real.call(this, k, v);
    };
  });
  await page.goto(`${httpUrl}/session/33333333-3333-4333-8333-333333333333?token=${token}`);
  await expect(page.getByTestId("composer_text")).toBeVisible({ timeout: 15000 });
  await page.getByTestId("composer_text").fill("not kept");
  await expect(page.getByTestId("draft_not_saved")).toHaveText("Draft couldn't be saved on this device");
  await expect(page.getByTestId("composer_send")).toBeEnabled();
  await page.screenshot({ path: shot("draft-8-sin-almacenamiento.png"), animations: "disabled" });
});

test("chat: sin voz el micro avisa y no captura", async ({ page }) => {
  await ensureSeed(page);
  // El hub anuncia `voice` y aun así la web no dicta: stub con aviso.
  await page.goto(`${httpUrl}/session/11111111-1111-4111-8111-111111111111?token=${token}`);
  await expect(page.getByTestId("composer")).toBeVisible({ timeout: 15000 });
  await expect(page.getByTestId("composer_mic")).toBeVisible();
  await expect(page.getByTestId("voice_unavailable")).toHaveCount(0);
  await page.getByTestId("composer_mic").click();
  await expect(page.getByTestId("voice_unavailable")).toContainText("isn't available");
});

test("chat: queued message shows Send now and clears once delivered", async ({ page }) => {
  await ensureSeed(page);
  const sent: unknown[] = [];
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string; payload: unknown };
      if (m.type !== "session.interrupt") return void server.send(raw);
      // Lo que haría el hub: corta el turno (turn_end interrupted) y el SDK toma el mensaje.
      sent.push(m.payload);
      // El hub responde al cerrarse el turno cortado: deja tiempo para un segundo toque.
      setTimeout(() => {
      const ts = Date.now();
      const event = { kind: "turn_end", outcome: "interrupted", numTurns: 1, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } };
      sql(`INSERT INTO events (session_id, ts, event) VALUES ('${QUEUED_SID}',${ts},'${JSON.stringify(event)}');`);
      ws.send(JSON.stringify({ type: "ack", ts, payload: { replyTo: m.id, result: null } }));
      ws.send(JSON.stringify({ type: "session.event", ts, payload: { sessionId: QUEUED_SID, seq: 9999, ts, event } }));
      }, 600);
    });
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto(`${httpUrl}/session/${QUEUED_SID}?token=${token}&theme=light`);
  const queued = page.locator(".msg-me[data-pending]");
  await expect(queued).toHaveCount(1, { timeout: 15000 });
  await expect(queued.getByTestId("user_message")).toContainText("Also validate the email field");
  await expect(queued.getByTestId("user_message_queued")).toHaveText("Queued");
  // El primer mensaje abrió el turno: no espera. Sin pista de steer en el compositor.
  await expect(page.getByTestId("user_message_send_now")).toHaveCount(1);
  await expect(page.getByTestId("composer")).not.toContainText("joins the current turn");
  await expect(page.getByTestId("composer_text")).toHaveAttribute("placeholder", "Message Ada…");
  await expect(page.getByTestId("turn_end")).toHaveCount(0);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "queued-send-now-light-phone.png") });
  // Doble toque en el mismo instante: un solo interrupt, y el botón se apaga mientras.
  await page.evaluate(() => {
    const b = document.querySelector('[data-testid="user_message_send_now"]') as HTMLButtonElement;
    b.click();
    b.click();
  });
  await expect(page.getByTestId("user_message_send_now")).toHaveText("Sending…");
  await expect(page.getByTestId("user_message_send_now")).toBeDisabled();
  await page.screenshot({ path: join(WEB_DIR, "test-results", "queued-sending-light-phone.png") });
  await expect(page.getByTestId("user_message_send_now")).toHaveCount(0);
  await expect(page.getByTestId("user_message_queued")).toHaveCount(0);
  expect(sent).toEqual([{ sessionId: QUEUED_SID }]);
  await expect(page.getByTestId("user_message").last()).toContainText("Also validate the email field");
  await page.screenshot({ path: join(WEB_DIR, "test-results", "queued-delivered-light-phone.png") });
  await page.goto(`${httpUrl}/session/${QUEUED_SID}?theme=dark`);
  await expect(page.getByTestId("turn_end")).toContainText("Interrupted", { timeout: 15000 });
  await expect(page.getByTestId("user_message_queued")).toHaveCount(0);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "queued-delivered-dark-phone.png") });
});

test("chat: after a stop mid-turn, the message that resumes the session is not queued", async ({ page }) => {
  await ensureSeed(page);
  await page.routeWebSocket(/\/ws/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { type: string; id: string; payload: { text?: string } };
      if (m.type !== "session.send") return void server.send(raw);
      // Lo que haría el hub al reanudar: registra tu mensaje (sin duringTurn: estaba
      // parada, test user-message-during-turn del hub) y la sesión pasa a running.
      const ts = Date.now();
      const event = { kind: "user_message", text: m.payload.text, mode: "steer" };
      sql(`INSERT INTO events (session_id, ts, event) VALUES ('${STOPPED_SID}',${ts},'${JSON.stringify(event)}'); UPDATE sessions SET state='running' WHERE id='${STOPPED_SID}';`);
      const seq = Number(spawnSync("sqlite3", [join(home, "hub.sqlite"), `SELECT MAX(seq) FROM events WHERE session_id='${STOPPED_SID}'`], { encoding: "utf8" }).stdout.trim());
      ws.send(JSON.stringify({ type: "ack", ts, payload: { replyTo: m.id, result: null } }));
      ws.send(JSON.stringify({ type: "session.event", ts, payload: { sessionId: STOPPED_SID, seq, ts, event } }));
      ws.send(JSON.stringify({ type: "session.status", ts, payload: { sessionId: STOPPED_SID, state: "running" } }));
    });
  });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto(`${httpUrl}/session/${STOPPED_SID}?token=${token}&theme=light`);
  await expect(page.getByTestId("user_message").first()).toContainText("Run the full suite", { timeout: 15000 });
  await page.getByTestId("composer_text").fill("Skip the slow tests");
  await page.getByTestId("composer_send").click();
  await expect(page.getByTestId("user_message").last()).toContainText("Skip the slow tests");
  await expect(page.getByTestId("stop_session")).toBeVisible();
  await expect(page.getByTestId("user_message_queued")).toHaveCount(0);
  await expect(page.getByTestId("user_message_send_now")).toHaveCount(0);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "resumed-not-queued-light-phone.png") });
  // Otro cliente (o una recarga) que no vio la parada pinta lo mismo: lo dice el evento.
  await page.reload();
  await expect(page.getByTestId("user_message").last()).toContainText("Skip the slow tests", { timeout: 15000 });
  await expect(page.getByTestId("stop_session")).toBeVisible();
  await expect(page.getByTestId("user_message_queued")).toHaveCount(0);
  await expect(page.getByTestId("user_message_send_now")).toHaveCount(0);
  await page.screenshot({ path: join(WEB_DIR, "test-results", "resumed-after-reload-light-phone.png") });
});

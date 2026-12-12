// Pasada visual c02c (guía docs/visual/guia.md): capturas web con el mismo
// tema y datos en claro/oscuro × teléfono (390×844) y tableta (800×1280
// portrait, como las referencias Compose de 1600×2560 @320), para comparar
// lado a lado con docs/visual/compose/*.png en docs/visual/comparacion.md.
// Hub de prueba real + seed 1.3/1.4 para tablero, detalle, sesiones e hilo;
// seed propio para el chat 1.1 (vista ?view=chat); vite dev para /kit y
// /requests (solo existen en dev).
import { expect, test, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f");
const DEV_PORT = 5197;
const BASE = `http://127.0.0.1:${DEV_PORT}`;
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let viteProc: ChildProcess | null = null;
let httpUrl = "";
let wsUrl = "";
let token = "";
let hubLogs = "";
let viteLogs = "";
let projA = "";
let projB = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-visual-"));
  projA = join(home, "projA");
  projB = join(home, "projB");
  mkdirSync(join(projA, ".potion"), { recursive: true });
  mkdirSync(join(projB, ".potion"), { recursive: true });
  writeFileSync(join(projA, "gates-passed-demo.log"), "ok\n");
  writeFileSync(
    join(projB, ".potion", "harness.json"),
    JSON.stringify({ gates: [{ name: "unit tests", run: "echo gate boom >&2; exit 1", on: ["review"] }] }),
  );
  writeFileSync(home + "/config.yaml", "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nsearch:\n  autostart: false\n");
  hubProc = spawn("bun", ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: join(WEB_DIR, "dist") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  hubProc.stdout?.on("data", (c: Buffer) => (hubLogs += c.toString()));
  hubProc.stderr?.on("data", (c: Buffer) => (hubLogs += c.toString()));
  const tokenPath = join(home, "token");
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    const match = /Potion hub escuchando en (ws:\/\/\S+)/.exec(hubLogs);
    if (match && existsSync(tokenPath)) {
      const t = readFileSync(tokenPath, "utf8").trim();
      if (t) {
        wsUrl = match[1]!;
        httpUrl = wsUrl.replace(/\/ws$/, "").replace("ws://", "http://");
        token = t;
        return;
      }
    }
    if (Date.now() > deadline) throw new Error(`Timeout esperando al hub.\n${hubLogs}`);
    if (hubProc.exitCode !== null) throw new Error(`El hub murió (exit ${hubProc.exitCode}).\n${hubLogs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

function stopTestHub(): void {
  hubProc?.kill("SIGTERM");
  hubProc = null;
  if (home) rmSync(home, { recursive: true, force: true });
  home = "";
}

async function startViteDev(): Promise<void> {
  viteProc = spawn("bunx", ["vite", "--port", String(DEV_PORT), "--strictPort"], {
    cwd: WEB_DIR,
    env: { ...process.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  viteProc.stdout?.on("data", (c: Buffer) => (viteLogs += c.toString()));
  viteProc.stderr?.on("data", (c: Buffer) => (viteLogs += c.toString()));
  const deadline = Date.now() + START_TIMEOUT_MS;
  for (;;) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      // Aún arrancando.
    }
    if (Date.now() > deadline) throw new Error(`Timeout esperando a vite dev.\n${viteLogs}`);
    if (viteProc.exitCode !== null) throw new Error(`vite dev murió (exit ${viteProc.exitCode}).\n${viteLogs}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

function stopViteDev(): void {
  viteProc?.kill("SIGTERM");
  viteProc = null;
}

async function seedBoard(page: Page): Promise<Record<string, string>> {
  await page.evaluate(
    async ({ url, tok, a, b }: { url: string; tok: string; a: string; b: string }) => {
      const ws = new WebSocket(url);
      await new Promise<void>((ok, fail) => {
        ws.onopen = () => ok();
        ws.onerror = () => fail(new Error("WS no abrió"));
      });
      let n = 0;
      const pending = new Map<string, (m: { type: string; payload?: { result?: unknown; code?: string; message?: string } }) => void>();
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data as string);
        const id = m.payload?.replyTo as string | undefined;
        if ((m.type === "ack" || m.type === "error") && id && pending.has(id)) pending.get(id)!(m);
      };
      const req = (type: string, payload: unknown = {}) => {
        const id = `e2e-${n++}`;
        return new Promise<{ ok: boolean; result?: unknown; error?: string }>((ok) => {
          pending.set(id, (m) =>
            ok(m.type === "ack" ? { ok: true, result: m.payload?.result } : { ok: false, error: `${m.payload?.code}: ${m.payload?.message}` }),
          );
          ws.send(JSON.stringify({ type, id, payload }));
        });
      };
      const hello = await req("hello", { token: tok, client: "desktop" });
      if (!hello.ok) throw new Error(`hello: ${hello.error}`);
      // El seed 1.3 deja 3 tarjetas (card-a/b/c) que ensucian el tablero:
      // las de curso a backlog y la terminada a archivadas (si existen).
      await req("card.move", { cardId: "card-b", to: "ready" });
      await req("card.move", { cardId: "card-b", to: "backlog" });
      await req("card.move", { cardId: "card-c", to: "ready" });
      await req("card.move", { cardId: "card-c", to: "backlog" });
      await req("card.archive", { cardId: "card-a" });
      const ids: Record<string, string> = {};
      const mk = async (key: string, projectDir: string, title: string) => {
        const r = await req("card.create", { projectDir, title, body: `${title} body`, feature: "pipeline" });
        if (!r.ok) throw new Error(`create ${key}: ${r.error}`);
        ids[key] = (r.result as { id: string }).id;
      };
      await mk("work", a, "Working now");
      await mk("rev", a, "Needs review");
      await mk("ver", a, "Already verified");
      await mk("done", a, "Finished work");
      await mk("blocked", a, "Stuck item");
      await mk("red", b, "Red gates");
      const move = async (key: string, to: string, reason?: string) => {
        const r = await req("card.move", { cardId: ids[key], to, ...(reason ? { reason } : {}) });
        if (!r.ok) throw new Error(`move ${key}→${to}: ${r.error}`);
      };
      for (const k of ["work", "rev", "ver", "done", "blocked", "red"]) await move(k, "ready");
      await move("work", "in_progress");
      await move("rev", "in_progress");
      await move("rev", "review");
      await move("ver", "in_progress");
      await move("ver", "review");
      const att = await req("evidence.attach", { cardId: ids["ver"], path: "gates-passed-demo.log", kind: "log" });
      if (!att.ok) throw new Error(`attach: ${att.error}`);
      const ev = ((att.result as { evidence: Array<{ id: string }> }).evidence.slice(-1)[0] as { id: string }).id;
      const vd = await req("verdict.submit", { cardId: ids["ver"], verdict: "PASS", reason: "looks good", evidenceIds: [ev] });
      if (!vd.ok) throw new Error(`verdict: ${vd.error}`);
      await move("done", "in_progress");
      await move("done", "review");
      const att2 = await req("evidence.attach", { cardId: ids["done"], path: "gates-passed-demo.log", kind: "log" });
      if (!att2.ok) throw new Error(`attach done: ${att2.error}`);
      const ev2 = ((att2.result as { evidence: Array<{ id: string }> }).evidence.slice(-1)[0] as { id: string }).id;
      const vd2 = await req("verdict.submit", { cardId: ids["done"], verdict: "PASS", reason: "ok", evidenceIds: [ev2] });
      if (!vd2.ok) throw new Error(`verdict done: ${vd2.error}`);
      await move("done", "done");
      await move("blocked", "in_progress");
      await move("blocked", "blocked", "waiting on API");
      await move("red", "in_progress");
      await move("red", "review");
      for (let i = 0; i < 100; i++) {
        const g = await req("board.get", {});
        if (!g.ok) throw new Error(`board.get: ${g.error}`);
        const red = (g.result as Array<{ id: string; gateRun?: { status: string } }>).find((c) => c.id === ids["red"]);
        if (red?.gateRun?.status === "failed") break;
        if (i === 99) throw new Error("los gates rojos no terminaron");
        await new Promise((r) => setTimeout(r, 300));
      }
      (window as unknown as { __ids: unknown }).__ids = ids;
      ws.close();
    },
    { url: wsUrl, tok: token, a: projA, b: projB },
  );
  return (await page.evaluate(() => (window as unknown as { __ids: Record<string, string> }).__ids)) as Record<string, string>;
}

/** Seed del chat 1.1 para la pasada visual (ids c-* para no chocar con 1.3):
 * un chat propio con 3 avisos del mismo hilo (grupo), tool calls plegadas,
 * chip card: y aviso de Potion, más un hilo con veredicto FAIL. Espejo del
 * seed de chat.spec.ts. */
function seedChat(): string {
  const now = Date.now();
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
  const ins = (s: string) => {
    const r = spawnSync("sqlite3", [join(home, "hub.sqlite"), s], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(`sqlite: ${r.stderr}`);
  };
  for (const [id, name] of [["ada", "Ada"], ["gum", "Gum"]]) {
    const dir = join(home, "personas", id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "persona.yaml"), `id: ${id}\nname: ${name}\nrole: helper\nmodel: haiku\nruntime: claude\n`);
    writeFileSync(join(dir, "soul.md"), "Persona de prueba.\n");
  }
  ins(
    `INSERT INTO sessions (id, persona_id, kind, runtime, node_id, project_dir, environment, started_by, title, state, runtime_session_id, parent_session_id, model, effort, permission_mode, created_at, updated_at, title_auto) VALUES ` +
      `('c-you-1','ada','persona','claude',NULL,${q(projA)},${q(projA)},'you','Ada · coordinar','running',NULL,NULL,'opus','medium','auto',${now - 9000},${now},0),` +
      `('c-gum-1','gum','persona','claude',NULL,${q(projA)},${q(projA)},'you','Gum · revisión','idle',NULL,NULL,'haiku',NULL,'default',${now - 8000},${now - 8000},0);`,
  );
  const ev = (sid: string, ts: number, e: object) => `('${sid}',${ts},${q(JSON.stringify(e))})`;
  ins(
    `INSERT INTO events (session_id, ts, event) VALUES ` +
      [
        ev("c-you-1", now - 8000, { kind: "user_message", text: "Haz la pantalla de login", mode: "steer" }),
        ev("c-you-1", now - 7900, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "lista la carpeta", input: { cmd: "ls" } }),
        ev("c-you-1", now - 7800, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "2 líneas", output: "a.txt\nb.txt\n" }),
        ev("c-you-1", now - 7000, {
          kind: "user_message",
          text: "«Gum · encargo» (c-gum-1) finished a turn: success.",
          mode: "queue",
          from: { kind: "potion", topic: "child_turn" },
        }),
        ev("c-you-1", now - 6000, { kind: "user_message", text: "Ya miré el plan.", mode: "queue", from: { kind: "agent", sessionId: "c-gum-1", personaId: "gum" } }),
        ev("c-you-1", now - 5000, { kind: "user_message", text: "Mira el login", mode: "queue", from: { kind: "agent", sessionId: "c-gum-1", personaId: "gum" } }),
        ev("c-you-1", now - 4000, { kind: "user_message", text: "Sigo con ello", mode: "queue", from: { kind: "agent", sessionId: "c-gum-1", personaId: "gum" } }),
        ...Array.from({ length: 20 }, (_, n) =>
          ev("c-you-1", now - 3000 + n * 10, { kind: "text", messageId: `f${n}`, text: `Línea ${n}: sigo mirando el login para que el feed desborde.` }),
        ),
        ev("c-gum-1", now - 7500, { kind: "text", messageId: "m1", text: "El diff vale.\n\n```json\n{\"verdict\":\"FAIL\",\"reason\":\"El botón sigue activo.\"}\n```" }),
      ].join(",") +
      `;`,
  );
  return projA;
}

test.beforeAll(async () => {
  await startViteDev();
  await startTestHub();
});
test.afterAll(() => {
  stopViteDev();
  stopTestHub();
});

async function shot(page: Page, url: string, name: string, width: number, height: number, wait: string): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(url);
  // Con la máquina compartida cargada la SPA tarda más de 5 s en pintar el shell
  // (página en blanco, sin snapshot): el mismo margen que la espera siguiente.
  await expect(page.getByTestId("app_shell")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId(wait).first()).toBeVisible({ timeout: 15_000 });
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name) });
}

async function shotDev(page: Page, path: string, name: string, width: number, wait: string): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${BASE}${path}`);
  await expect(page.getByTestId(wait)).toBeVisible({ timeout: 15_000 });
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name), fullPage: true });
}

test("visual: tablero, detalle, sesiones, hilo, chat y kit en claro/oscuro × teléfono/tableta", async ({ page }) => {
  // ~40 capturas seguidas: sin carga tarda ~1,6 min y el límite global (120 s)
  // lo dejaba al borde; con la máquina compartida cargada se pasaba (J2, cc3fc67a).
  test.setTimeout(300_000);
  // Seed de sesiones 1.3 directo en el sqlite del hub de prueba.
  const r = spawnSync("bun", [join(WEB_DIR, "e2e/seed-sessions.ts"), home], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`seed sesiones falló:\n${r.stdout}\n${r.stderr}`);
  // 3 avisos del mismo hilo → grupo; el chip card: sale con el opt-in.
  const comb: Array<{ theme: "light" | "dark"; width: number; height: number; tag: "phone" | "tablet" }> = [
    { theme: "light", width: 390, height: 844, tag: "phone" },
    { theme: "dark", width: 390, height: 844, tag: "phone" },
    { theme: "light", width: 800, height: 1280, tag: "tablet" },
    { theme: "dark", width: 800, height: 1280, tag: "tablet" },
  ];
  // Sesiones e hilo con la semilla 1.3 sola (el seed del chat añadiría filas).
  for (const c of comb) {
    const q = `token=${token}&theme=${c.theme}`;
    await shot(page, `${httpUrl}/?${q}`, `web-sessions-${c.theme}-${c.tag}.png`, c.width, c.height, "session_list");
    await shot(page, `${httpUrl}/tasks?${q}`, `web-agent-tasks-${c.theme}-${c.tag}.png`, c.width, c.height, "agent_tasks_list");
    await shot(page, `${httpUrl}/session/s-you-1?${q}`, `web-thread-${c.theme}-${c.tag}.png`, c.width, c.height, "session_detail");
    await shot(page, `${httpUrl}/session/s-agent-1?${q}`, `web-threadview-${c.theme}-${c.tag}.png`, c.width, c.height, "thread_view");
  }
  seedChat();
  const ids = await seedBoard(page);
  for (const c of comb) {
    const q = `token=${token}&theme=${c.theme}`;
    await shot(page, `${httpUrl}/board?${q}`, `web-board-${c.theme}-${c.tag}.png`, c.width, c.height, "board");
    await shot(page, `${httpUrl}/card/${ids["ver"]}?${q}`, `web-card-detail-${c.theme}-${c.tag}.png`, c.width, c.height, "card_detail");
    await shot(page, `${httpUrl}/card/${ids["red"]}?${q}`, `web-card-gates-${c.theme}-${c.tag}.png`, c.width, c.height, "gate_run");
    // Chat 1.1 (vista ?view=chat): feed con grupo de avisos + compositor +
    // pie; hilo con veredicto FAIL.
    await page.goto(`${httpUrl}/session/c-you-1?view=chat&${q}`);
    // El grupo nombra la persona (personas del hub cargadas, no el id crudo).
    await expect(page.getByTestId("agent_notice_group")).toContainText("Gum replied", { timeout: 15_000 });
    // Foto directa (sin recargar: la anterior ya esperó el nombre resuelto).
    await page.setViewportSize({ width: c.width, height: c.height });
    mkdirSync(RUN_DIR, { recursive: true });
    await page.screenshot({ path: join(RUN_DIR, `web-chat-${c.theme}-${c.tag}.png`) });
    // Herramientas plegables: la tool call al centro antes de la foto (el
    // feed baja solo al final, donde está el streaming).
    await expect(page.getByTestId("tool_call").first()).toBeVisible({ timeout: 15_000 });
    await page.getByTestId("tool_call").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(RUN_DIR, `web-chat-tools-${c.theme}-${c.tag}.png`) });
    await shot(
      page,
      `${httpUrl}/session/c-gum-1?view=chat&${q}`,
      `web-chat-verdict-${c.theme}-${c.tag}.png`,
      c.width,
      c.height,
      "verdict_card",
    );
    // Kit y clarify/RequestCard (solo dev): mismas 4 combinaciones.
    await shotDev(page, `/kit?theme=${c.theme}`, `web-kit-${c.theme}-${c.tag}.png`, c.width, "kit_page");
    await shotDev(page, `/requests?theme=${c.theme}`, `web-clarify-${c.theme}-${c.tag}.png`, c.width, "requests_page");
  }
  // El grupo de avisos se despliega al optar por mensajes de agentes.
  await page.setViewportSize({ width: 800, height: 1280 });
  await page.goto(`${httpUrl}/session/c-you-1?view=chat&token=${token}&theme=light`);
  await expect(page.getByTestId("agent_notice_group")).toBeVisible({ timeout: 15_000 });
});

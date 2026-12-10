// Pasada visual c02cbdf9 (guía docs/visual/guia.md): capturas web con el
// mismo tema y datos en claro/oscuro × teléfono/tableta, para comparar lado
// a lado con docs/visual/compose/*.png. Hub de prueba real + seed 1.3 y
// tarjetas del tablero; la web sale de web/dist (bun run build antes).
// Kit y /requests (solo dev) los cubren sus specs; aquí: tablero, detalle,
// sesiones e hilo.
import { expect, test, type Page } from "@playwright/test";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUN_DIR = resolve(WEB_DIR, "../.potion/runs/c02cbdf9-c969-4a5b-b921-bd9a6d0f7f1f");
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let httpUrl = "";
let wsUrl = "";
let token = "";
let logs = "";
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

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

async function shot(page: Page, url: string, name: string, width: number, height = 900, wait?: string): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto(url);
  await expect(page.getByTestId("app_shell")).toBeVisible();
  if (wait) await expect(page.getByTestId(wait).first()).toBeVisible({ timeout: 15_000 });
  mkdirSync(RUN_DIR, { recursive: true });
  await page.screenshot({ path: join(RUN_DIR, name) });
}

test("visual: tablero, detalle, sesiones y clarify en claro/oscuro × teléfono/escritorio", async ({ page }) => {
  // Seed de sesiones 1.3 directo en el sqlite del hub de prueba.
  const r = spawnSync("bun", [join(WEB_DIR, "e2e/seed-sessions.ts"), home], { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`seed sesiones falló:\n${r.stdout}\n${r.stderr}`);
  const ids = await seedBoard(page);
  const comb: Array<{ theme: "light" | "dark"; width: number; tag: string; height: number }> = [
    { theme: "light", width: 1280, tag: "desktop", height: 900 },
    { theme: "dark", width: 1280, tag: "desktop", height: 900 },
    { theme: "light", width: 390, tag: "phone", height: 844 },
    { theme: "dark", width: 390, tag: "phone", height: 844 },
  ];
  for (const c of comb) {
    const q = `token=${token}&theme=${c.theme}`;
    // Tablero: vista viva (in_progress + review).
    await shot(page, `${httpUrl}/board?${q}`, `web-board-${c.theme}-${c.tag}.png`, c.width, c.height, "board");
    // Detalle con evidencia PASS (ver) y gates rojos (red).
    await shot(page, `${httpUrl}/card/${ids["ver"]}?${q}`, `web-card-detail-${c.theme}-${c.tag}.png`, c.width, c.height, "card_detail");
    await shot(page, `${httpUrl}/card/${ids["red"]}?${q}`, `web-card-gates-${c.theme}-${c.tag}.png`, c.width, c.height, "gate_run");
    // Sesiones: lista + hilo agente↔agente.
    await shot(page, `${httpUrl}/?${q}`, `web-sessions-${c.theme}-${c.tag}.png`, c.width, c.height, "session_list");
    await shot(page, `${httpUrl}/session/s-you-1?${q}`, `web-thread-${c.theme}-${c.tag}.png`, c.width, c.height, "session_detail");
  }
  // Clarify/RequestCard: /requests solo existe en dev; aquí el esqueleto
  // se ve en el aviso del hilo (agent_notice_row) y en el detalle.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${httpUrl}/session/s-you-1?token=${token}&theme=light`);
  await expect(page.getByTestId("agent_notice_row").first()).toBeVisible();
});

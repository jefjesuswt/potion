// E2E del tablero (Web 1.4): vista viva, backlog, cerradas, /card/:id,
// archivar con confirm + deshacer, bloqueadas pendientes de hub, mover con
// motivo y gates rojos de verdad (harness con gate que falla).
// Playwright levanta su propio hub (POTION_HOME temporal) y su Chromium.
import { expect, test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HUB_DIR = resolve(WEB_DIR, "../hub");
const RUNS = "/home/jeffrey/.potion/worktrees/potion-2b792538/.potion/runs/e5419be7-75f4-4745-b59c-081e15bab587";
const START_TIMEOUT_MS = 60_000;

let home = "";
let hubProc: ChildProcess | null = null;
let wsUrl = "";
let httpUrl = "";
let token = "";
let logs = "";
let projA = "";
let projB = "";

async function startTestHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-web-board-"));
  projA = join(home, "projA");
  projB = join(home, "projB");
  mkdirSync(join(projA, ".potion"), { recursive: true });
  mkdirSync(join(projB, ".potion"), { recursive: true });
  writeFileSync(join(projA, "gates-passed-demo.log"), "ok\n");
  writeFileSync(
    join(projB, ".potion", "harness.json"),
    JSON.stringify({ gates: [{ name: "unit tests", run: "echo gate boom >&2; exit 1", on: ["review"] }] }),
  );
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

async function seed(page: Page): Promise<void> {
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
      const ids: Record<string, string> = {};
      const mk = async (key: string, projectDir: string, title: string) => {
        const r = await req("card.create", { projectDir, title, body: `${title} body`, feature: "pipeline" });
        if (!r.ok) throw new Error(`create ${key}: ${r.error}`);
        ids[key] = (r.result as { id: string }).id;
      };
      await mk("backlog", a, "Backlog issue");
      await mk("ready", a, "Ready task");
      await mk("work", a, "Working now");
      await mk("rev", a, "Needs review");
      await mk("ver", a, "Already verified");
      await mk("done", a, "Finished work");
      await mk("blocked", a, "Stuck item");
      await mk("red", b, "Red gates");
      await mk("discard", a, "Abandoned idea");
      const move = async (key: string, to: string, reason?: string) => {
        const r = await req("card.move", { cardId: ids[key], to, ...(reason ? { reason } : {}) });
        if (!r.ok) throw new Error(`move ${key}→${to}: ${r.error}`);
      };
      await move("ready", "ready");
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
      // Gates rojos de verdad: el harness de projB falla; la tarjeta se queda
      // en curso con la pasada fallida (los gates corren en segundo plano).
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
      // Descartada: backlog archivada con motivo.
      const arc = await req("card.archive", { cardId: ids["discard"], reason: "not doing" });
      if (!arc.ok) throw new Error(`archive discard: ${arc.error}`);
      (window as unknown as { __ids: unknown }).__ids = ids;
      ws.close();
    },
    { url: wsUrl, tok: token, a: projA, b: projB },
  );
}

test.beforeAll(startTestHub);
test.afterAll(stopTestHub);

test("tablero: viva, backlog, cerradas y detalle por /card/:id", async ({ page }) => {
  await seed(page);
  const ids = (await page.evaluate(() => (window as unknown as { __ids: Record<string, string> }).__ids)) as Record<string, string>;

  await page.goto(`${httpUrl}/board?token=${token}`);
  await expect(page.getByTestId("board")).toBeVisible();

  // Vista viva: in_progress + review, nada de backlog/ready/done/blocked.
  await expect(page.getByTestId("board_tab_live")).toBeVisible();
  await expect(page.getByText("Working now")).toBeVisible();
  await expect(page.getByText("Needs review")).toBeVisible();
  await expect(page.getByText("Backlog issue")).toBeHidden();
  await expect(page.getByText("Finished work")).toBeHidden();

  // Tira del pipeline en la tarjeta con gates rojos + badge de reintentos.
  const redTile = page.getByTestId(`card_tile_${ids["red"]!.slice(0, 8)}`);
  await expect(page.getByTestId(`pipeline_${ids["red"]!.slice(0, 8)}`)).toBeVisible();
  await expect(redTile.getByText("✕ unit tests")).toBeVisible();

  // Backlog aparte.
  await page.getByTestId("board_tab_backlog").click();
  await expect(page.getByText("Backlog issue")).toBeVisible();
  await expect(page.getByText("Ready task")).toBeVisible();
  await expect(page.getByText("Working now")).toBeHidden();

  // Cerradas: done + verified + blocked, con botones de limpieza.
  await page.getByTestId("board_tab_closed").click();
  await expect(page.getByText("Finished work")).toBeVisible();
  await expect(page.getByText("Already verified")).toBeVisible();
  await expect(page.getByText("Stuck item")).toBeVisible();
  await expect(page.getByTestId("archive_done_btn")).toBeVisible();
  await page.getByTestId("archive_blocked_btn").click();
  await expect(page.getByTestId("archive_blocked_na")).toContainText("cambio de hub");

  // Detalle por /card/:id: mover con motivo, Mark done en verified, gates y evidencia.
  await page.goto(`${httpUrl}/card/${ids["ver"]}?token=${token}`);
  await expect(page.getByTestId("card_detail")).toContainText("Already verified");
  await expect(page.getByTestId("mark_done_btn")).toBeVisible();
  await expect(page.getByTestId("steer_field")).toBeHidden();
  await expect(page.getByTestId("evidence_section")).toBeVisible();

  await page.goto(`${httpUrl}/card/${ids["red"]}?token=${token}`);
  await expect(page.getByTestId("gate_run")).toBeVisible();
  await expect(page.getByTestId("gate_output")).toContainText("boom");

  // Archivar terminadas con confirm + deshacer.
  await page.goto(`${httpUrl}/board?token=${token}`);
  await page.getByTestId("board_tab_closed").click();
  await page.getByTestId("archive_done_btn").click();
  await expect(page.getByTestId("archive_confirm")).toContainText("¿Archivar");
  await page.getByTestId("archive_go").click();
  await expect(page.getByTestId("archive_undo")).toBeVisible();
  await page.getByTestId("archive_undo").getByRole("button", { name: "Deshacer" }).click();
  await expect(page.getByText("Finished work")).toBeVisible();

  // Vista Archived con la descartada.
  await page.getByTestId("board_tab_archived").click();
  await expect(page.getByTestId(`archived_card_${ids["discard"]!.slice(0, 8)}`)).toBeVisible();
  await expect(page.getByTestId(`archived_discarded_${ids["discard"]!.slice(0, 8)}`)).toContainText("Descartada");

  mkdirSync(RUNS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${httpUrl}/board?token=${token}`);
  await page.screenshot({ path: join(RUNS, "board-desktop.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${httpUrl}/board?token=${token}`);
  await page.screenshot({ path: join(RUNS, "board-390.png") });
  await page.goto(`${httpUrl}/card/${ids["red"]}?token=${token}`);
  await page.screenshot({ path: join(RUNS, "card-desktop.png") });
});

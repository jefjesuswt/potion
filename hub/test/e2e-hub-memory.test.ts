import { afterAll, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, type ChildProcess } from "node:child_process";

const HUB_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = dirname(HUB_DIR);
const SEED = join(ROOT, "web", "e2e", "seed-sessions.ts");
const WEB_DIR = join(ROOT, "web", "dist");

/** Tope de RSS del hub de prueba tras el seed (tarjeta 513ae43a): el hub que
 *  leía el HOME real se iba a GBs y tumbaba el hub de verdad por OOM. */
const MAX_RSS_KB = 400 * 1024;

function rssKb(pid: number): number {
  try {
    const m = readFileSync(`/proc/${pid}/status`, "utf8").match(/VmRSS:\s+(\d+)\s*kB/);
    if (m) return Number(m[1]);
  } catch { /* sin /proc: ps */ }
  const out = Bun.spawnSync(["ps", "-o", "rss=", "-p", String(pid)]).stdout.toString().trim();
  const n = Number(out);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`no se pudo leer el RSS de ${pid}`);
  return n;
}

let hubProc: ChildProcess | null = null;
let home = "";
let wsUrl = "";
let token = "";

async function startSeededHub(): Promise<void> {
  home = mkdtempSync(join(tmpdir(), "potion-hub-mem-"));
  writeFileSync(
    join(home, "config.yaml"),
    "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nminFreeMemoryMb: 0\nsearch:\n  autostart: false\n",
  );
  // Token fijo: el hub lo reutiliza (TokenStore.loadOrCreate) y el hello es determinista.
  token = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff";
  writeFileSync(join(home, "token"), token + "\n");
  let logs = "";
  hubProc = spawn(process.execPath, ["src/main.ts"], {
    cwd: HUB_DIR,
    env: { ...process.env, POTION_HOME: home, POTION_WEB_DIR: WEB_DIR, POTION_LOOSE: "off" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  hubProc.stdout?.on("data", (c: Buffer) => (logs += c.toString()));
  hubProc.stderr?.on("data", (c: Buffer) => (logs += c.toString()));
  const deadline = Date.now() + 60_000;
  for (;;) {
    const match = /Potion hub escuchando en (ws:\/\/\S+)/.exec(logs);
    const tokenPath = join(home, "token");
    if (match && existsSync(tokenPath)) {
      const t = readFileSync(tokenPath, "utf8").trim();
      if (t) {
        wsUrl = match[1]!;
        token = t;
        break;
      }
    }
    if (Date.now() > deadline) throw new Error(`el hub de prueba no arrancó:\n${logs}`);
    if (hubProc.exitCode !== null) throw new Error(`el hub de prueba murió:\n${logs}`);
    await new Promise((r) => setTimeout(r, 100));
  }
  // Seed 1.3 del e2e (sesiones, tarjetas, nodo, personas): el RSS se mide tras él.
  const seed = Bun.spawnSync([process.execPath, SEED, home], { stdout: "pipe", stderr: "pipe" });
  if (seed.exitCode !== 0) throw new Error(`seed-sessions falló: ${seed.stderr.toString()}`);
  console.log("hub dice:", logs.split("\n").filter((l) => l.includes("Personas:")).join(" | ").slice(0, 300));
}

async function wsCall(type: string, payload: unknown): Promise<unknown> {
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((ok, fail) => {
    ws.onopen = () => ok();
    ws.onerror = () => fail(new Error("WS no abrió"));
  });
  try {
    let seq = 0;
    const call = (t: string, p: unknown) =>
      new Promise<unknown>((ok, fail) => {
        const id = `m${++seq}`;
        const to = setTimeout(() => fail(new Error(`timeout ${t}`)), 30_000);
        const h = (e: MessageEvent) => {
          const m = JSON.parse(String(e.data)) as { type: string; payload?: { replyTo?: string; result?: unknown; message?: string; code?: string } };
          if (m.type !== "ack" && m.type !== "error") return;
          if (m.payload?.replyTo !== id) return;
          clearTimeout(to);
          ws.removeEventListener("message", h);
          m.type === "ack" ? ok(m.payload?.result) : fail(new Error(`${t}: ${m.payload?.code}: ${m.payload?.message}`));
        };
        ws.addEventListener("message", h);
        ws.send(JSON.stringify({ type: t, id, payload: p }));
      });
    await call("hello", { token });
    return await call(type, payload);
  } finally {
    ws.close();
  }
}

afterAll(() => {
  hubProc?.kill("SIGTERM");
  hubProc = null;
  if (home) rmSync(home, { recursive: true, force: true });
  home = "";
});

describe("memoria del hub de prueba (tarjeta 513ae43a)", () => {
  test("tras el seed arranca con menos de 400 MB y loose.list no lo dispara", async () => {
    await startSeededHub();
    console.log(`hub pid=${hubProc!.pid} ws=${wsUrl}`);
    const afterSeed = rssKb(hubProc!.pid!);
    console.log(`RSS tras seed: ${(afterSeed / 1024).toFixed(0)} MB (tope 400 MB)`);
    expect(afterSeed).toBeLessThan(MAX_RSS_KB);
    // La web pide loose.list al abrirse: con el HOME real aquí se iba a GBs.
    // Con POTION_LOOSE=off no hay fuentes: vacío (si volviera a leer el HOME
    // real, en esta máquina serían ~289 sesiones y este expect caería).
    const loose = (await wsCall("loose.list", {})) as unknown[];
    expect(loose).toEqual([]);
    const afterLoose = rssKb(hubProc!.pid!);
    console.log(`RSS tras loose.list (${loose.length} sesiones): ${(afterLoose / 1024).toFixed(0)} MB (tope 400 MB)`);
    expect(afterLoose).toBeLessThan(MAX_RSS_KB);
    // La web lo pide en cada página (el visual-pass hace ~40): repetir no debe acumular.
    for (let i = 0; i < 5; i++) await wsCall("loose.list", {});
    const afterRepeat = rssKb(hubProc!.pid!);
    console.log(`RSS tras 5× loose.list: ${(afterRepeat / 1024).toFixed(0)} MB (tope 400 MB)`);
    expect(afterRepeat).toBeLessThan(MAX_RSS_KB);
  }, 90_000);
});

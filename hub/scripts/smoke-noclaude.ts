// Smoke funcional del hub real sin Claude (sin cuota).
// Arranca src/main.ts con un POTION_HOME temporal y comprueba por WebSocket:
// hello, personas.list, card.create, card.move y search.status.
//   bun scripts/smoke-noclaude.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";
import { PersonaSummary, SearchStatus, type Card } from "../src/protocol/index.ts";

const START_TIMEOUT_MS = 15_000;
const STOP_TIMEOUT_MS = 2_000;
const HUB_DIR = resolve(import.meta.dir, "..");

const t0 = Date.now();
const home = mkdtempSync(join(tmpdir(), "potion-smoke-noclaude-"));
const projectDir = mkdtempSync(join(tmpdir(), "potion-smoke-noclaude-project-"));

const personaDir = join(home, "personas", "kai");
mkdirSync(personaDir, { recursive: true });
writeFileSync(join(personaDir, "persona.yaml"), "id: kai\nname: Kai\nrole: worker\nmodel: haiku\n");
writeFileSync(join(personaDir, "soul.md"), "Persona de prueba.\n");
writeFileSync(
  join(home, "config.yaml"),
  "host: 127.0.0.1\nport: 0\nclaudeExecutable: unused\nsearch:\n  autostart: false\n",
);

const hubProc = Bun.spawn([process.execPath, "src/main.ts"], {
  cwd: HUB_DIR,
  env: { ...process.env, POTION_HOME: home },
  stdout: "pipe",
  stderr: "pipe",
});

let stdoutLog = "";
let stderrLog = "";
const drain = async (stream: ReadableStream<Uint8Array>, onChunk: (text: string) => void) => {
  const decoder = new TextDecoder();
  for await (const chunk of stream) onChunk(decoder.decode(chunk, { stream: true }));
};
void drain(hubProc.stdout, (s) => (stdoutLog += s));
void drain(hubProc.stderr, (s) => (stderrLog += s));

async function waitForHub(): Promise<{ url: string; token: string }> {
  const tokenPath = join(home, "token");
  const deadline = Date.now() + START_TIMEOUT_MS;
  let exited = false;
  let exitCode: number | null = null;
  void hubProc.exited.then((code) => {
    exited = true;
    exitCode = code;
  });

  while (Date.now() < deadline) {
    if (exited) {
      throw new Error(`El hub terminó antes de arrancar (exit ${exitCode}).\n${stdoutLog}\n${stderrLog}`);
    }
    const match = /Potion hub escuchando en (ws:\/\/\S+)/.exec(stdoutLog);
    if (match && existsSync(tokenPath)) {
      const token = readFileSync(tokenPath, "utf8").trim();
      if (token) return { url: match[1]!, token };
    }
    await Bun.sleep(50);
  }
  throw new Error(`Timeout esperando al hub (${START_TIMEOUT_MS}ms).\n${stdoutLog}\n${stderrLog}`);
}

const checks: [string, boolean][] = [];
let client: HubClient | undefined;

try {
  const { url, token } = await waitForHub();
  client = await HubClient.connect(url);

  await client.request("hello", { token });
  checks.push(["hello autenticado y welcome recibido", client.received.some((m) => m.type === "welcome")]);

  const parsedPersonas = PersonaSummary.array().safeParse(await client.request("personas.list", {}));
  checks.push([
    `personas.list devuelve la persona sembrada (${parsedPersonas.success ? parsedPersonas.data.map((p) => p.id).join(", ") : "inválido"})`,
    parsedPersonas.success && parsedPersonas.data.some((p) => p.id === "kai" && p.name === "Kai"),
  ]);

  const created = (await client.request("card.create", {
    projectDir,
    title: "Smoke card",
    body: "Verificación funcional sin Claude",
  })) as Card;
  checks.push([
    `card.create crea la tarjeta en backlog (${created.id})`,
    Boolean(created.id) && created.status === "backlog" && created.title === "Smoke card",
  ]);

  const moved = (await client.request("card.move", { cardId: created.id, to: "ready" })) as Card;
  checks.push([
    `card.move mueve la tarjeta a ready (${moved.status})`,
    moved.id === created.id && moved.status === "ready",
  ]);

  const search = await client.request("search.status", {});
  const parsedSearch = SearchStatus.safeParse(search);
  checks.push([
    `search.status responde con estado válido (${parsedSearch.success ? parsedSearch.data.state : "inválido"})`,
    parsedSearch.success && parsedSearch.data.autostart === false,
  ]);
} catch (err) {
  checks.push([`error: ${(err as Error).message}`, false]);
} finally {
  client?.close();
  hubProc.kill("SIGTERM");
  const stopped = await Promise.race([hubProc.exited.then(() => true), Bun.sleep(STOP_TIMEOUT_MS).then(() => false)]);
  if (!stopped) {
    hubProc.kill("SIGKILL");
    await hubProc.exited;
  }
  rmSync(home, { recursive: true, force: true });
  rmSync(projectDir, { recursive: true, force: true });

  const passed = checks.filter(([, ok]) => ok).length;
  for (const [name, ok] of checks) console.log(`${ok ? "✅" : "❌"} ${name}`);
  const allOk = checks.length > 0 && passed === checks.length;
  console.log(`smoke-noclaude: ${passed}/${checks.length} checks ${allOk ? "OK" : "FAIL"} (${Date.now() - t0}ms)`);
  process.exit(allOk ? 0 : 1);
}

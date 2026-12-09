import { fakeBrowser } from "./fake-browser.ts";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { TokenStore } from "../../src/api/token-store.ts";
import { createHub } from "../../src/app.ts";
import { HubClient } from "../../src/client/hub-client.ts";
import { FakeRuntime } from "./fake-runtime.ts";
import type { AgentRuntime } from "../../src/runtime/agent-runtime.ts";
import type { HubOptions, PushOptions } from "../../src/app.ts";

export const TOKEN = "test-token";
const EXAMPLE_PERSONAS = join(import.meta.dir, "../../../personas.example");

/** Un puerto TCP libre ahora mismo (para tests que necesitan un puerto fijo). */
export async function freePort(): Promise<number> {
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("ok") });
  const port = server.port!;
  await server.stop(true);
  return port;
}

/** Directorio temporal con las personas de ejemplo copiadas. */
export function tempHome(): { home: string; personasDir: string; projectDir: string } {
  const home = mkdtempSync(join(tmpdir(), "potion-test-"));
  const personasDir = join(home, "personas");
  cpSync(EXAMPLE_PERSONAS, personasDir, { recursive: true });
  const projectDir = mkdtempSync(join(tmpdir(), "potion-project-"));
  return { home, personasDir, projectDir };
}

/** Hub completo en un puerto libre, con runtime falso y base en memoria. */
export async function startTestHub(
  opts: {
    maxConcurrentSessions?: number;
    runtimeLimits?: Record<string, number>;
    freeMemoryMb?: number;
    push?: PushOptions;
    /** Para reabrir el hub sobre la misma base y las mismas carpetas (tests de reinicio). */
    reuse?: { dbPath: string; dirs: ReturnType<typeof tempHome> };
    runtime?: FakeRuntime;
    extraRuntimes?: Record<string, AgentRuntime>;
    helloTimeoutMs?: number;
    interruptTurnEndTimeoutMs?: number;
    /** Si es false no hace hello: devuelve el cliente sin autenticar. */
    authenticate?: boolean;
    folders?: HubOptions["folders"];
    github?: HubOptions["github"];
    looseSources?: HubOptions["looseSources"];
    gateSpawn?: HubOptions["gateSpawn"];
    ptySpawn?: HubOptions["ptySpawn"];
    reflectAsk?: HubOptions["reflectAsk"];
    browser?: ReturnType<typeof fakeBrowser>;
    search?: HubOptions["search"];
    onShutdown?: HubOptions["onShutdown"];
    onRestart?: HubOptions["onRestart"];
    host?: string;
    /** Puerto fijo (para probar el candado de instancia); por defecto efímero. */
    port?: number;
    /** La web única que sirve el hub (docs/web-migration.md §1.2). */
    webDir?: string;
    webDev?: boolean;
    webDevPort?: number;
    node?: HubOptions["node"];
    nodeTimings?: HubOptions["nodeTimings"];
    nodes?: HubOptions["nodes"];
  } = {},
) {
  const dirs = opts.reuse?.dirs ?? tempHome();
  const runtime = opts.runtime ?? new FakeRuntime();
  const browser = opts.browser ?? fakeBrowser();
  const hub = createHub({
    dbPath: opts.reuse?.dbPath ?? ":memory:",
    personasDir: dirs.personasDir,
    host: opts.host ?? "127.0.0.1",
    port: opts.port ?? 0,
    maxConcurrentSessions: opts.maxConcurrentSessions ?? 2,
    gateSpawn: opts.gateSpawn,
    ptySpawn: opts.ptySpawn,
    runtimeLimits: opts.runtimeLimits,
    minFreeMemoryMb: 1024,
    runtime,
    extraRuntimes: opts.extraRuntimes,
    tokens: TokenStore.fixed(TOKEN),
    memoryProbe: () => opts.freeMemoryMb ?? 8192,
    push: opts.push,
    helloTimeoutMs: opts.helloTimeoutMs,
    webDir: opts.webDir,
    webDev: opts.webDev,
    webDevPort: opts.webDevPort,
    interruptTurnEndTimeoutMs: opts.interruptTurnEndTimeoutMs,
    folders: opts.folders,
    github: opts.github,
    looseSources: opts.looseSources ?? {},
    reflectAsk: opts.reflectAsk,
    browser,
    search: opts.search,
    onShutdown: opts.onShutdown,
    onRestart: opts.onRestart,
    node: opts.node,
    nodeTimings: opts.nodeTimings,
    nodes: opts.nodes,
  });
  const client = await HubClient.connect(hub.url);
  if (opts.authenticate !== false) await client.request("hello", { token: TOKEN });
  return { hub, runtime, client, browser, ...dirs };
}

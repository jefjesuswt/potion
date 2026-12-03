import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HubClient } from "../src/client/hub-client.ts";
import type { LooseSource } from "../src/loose/loose-source.ts";
import { NODE_ALLOWED_CALLS, NodeLink } from "../src/nodes/node-link.ts";
import { deriveMainHttpUrl, deriveNodeWsUrl, loadNodeConfig, nodeConfigPath, pairWithMain, parseNodePairArgs } from "../src/nodes/node-pairing.ts";
import { hashNodeToken, NodeRepository } from "../src/nodes/node-repository.ts";
import type {
  LooseHistory,
  LooseRuntime,
  LooseRuntimeInfo,
  LooseSession,
  NodeSummary,
  PermissionRequest,
  QuestionSet,
  SessionSummary,
} from "../src/protocol/index.ts";
import { openDatabase } from "../src/store/database.ts";
import { SessionRepository } from "../src/store/session-repository.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome, TOKEN } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;

const openHubs: TestHub[] = [];
const openClients: HubClient[] = [];

afterEach(async () => {
  for (const c of openClients.splice(0)) c.close();
  for (const h of openHubs.splice(0).reverse()) {
    h.client.close();
    await h.hub.close();
  }
});

function track<T extends TestHub>(t: T): T {
  openHubs.push(t);
  return t;
}

function fakeSource(opts: {
  runtime: LooseRuntime;
  sessions: LooseSession[];
  history?: Record<string, LooseHistory>;
  searched?: string[];
  delayMs?: number;
  fail?: boolean;
}): LooseSource {
  return {
    runtime: opts.runtime,
    canFork: opts.runtime !== "agy",
    async list() {
      if (opts.delayMs) await Bun.sleep(opts.delayMs);
      if (opts.fail) throw new Error("source exploded");
      return opts.sessions;
    },
    async history(id) {
      return opts.history?.[id] ?? null;
    },
    async searched() {
      return opts.searched ?? [`/fake/${opts.runtime}`];
    },
  };
}

/** Empareja y arranca un nodo real conectado al hub principal (dos hubs en la misma máquina). */
async function startPairedNode(
  main: TestHub,
  opts: {
    name?: string;
    host?: string;
    runtime?: FakeRuntime;
    looseSources?: Partial<Record<LooseRuntime, LooseSource>>;
    heartbeatMs?: number;
    initialReconnectMs?: number;
    maxReconnectMs?: number;
    reuse?: { dbPath: string; dirs: ReturnType<typeof tempHome> };
  } = {},
) {
  const dirs = opts.reuse?.dirs ?? tempHome();
  const { pin } = (await main.client.request("node.pair.create", {})) as { pin: string; expiresAt: number };
  const cfg = await pairWithMain({ main: main.hub.url, pin, name: opts.name ?? "laptop", home: dirs.home });
  const nodeHub = track(
    await startTestHub({
      reuse: { dbPath: opts.reuse?.dbPath ?? ":memory:", dirs },
      host: opts.host ?? "127.0.0.1",
      runtime: opts.runtime,
      looseSources: opts.looseSources,
      nodeTimings: {
        heartbeatMs: opts.heartbeatMs ?? 500,
        initialReconnectMs: opts.initialReconnectMs ?? 50,
        maxReconnectMs: opts.maxReconnectMs ?? 200,
      },
      authenticate: false,
    }),
  );
  // Espera a que el nodo aparezca online en el principal.
  await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === cfg.nodeId && n.online));
  return { ...nodeHub, nodeId: cfg.nodeId, nodeToken: cfg.token, nodeConfig: cfg };
}

describe("NodeRepository y hash del token", () => {
  test("guarda solo el hash sha256 del token y autentica en tiempo constante", () => {
    const db = openDatabase(":memory:");
    try {
      const repo = new NodeRepository(db, { newId: () => "node-1", now: () => 1_000 });
      const { node, token } = repo.create("laptop");

      expect(node).toEqual({ id: "node-1", name: "laptop", createdAt: 1_000, lastSeenAt: null, runtimes: [] });
      expect(token).toMatch(/^[0-9a-f]{64}$/);

      // En SQLite nunca aparece el token en claro, solo su hash sha256.
      const raw = db.query("SELECT token_hash FROM nodes WHERE id = 'node-1'").get() as { token_hash: string };
      expect(raw.token_hash).toBe(hashNodeToken(token));
      expect(raw.token_hash).not.toBe(token);

      expect(repo.authenticate(token)?.id).toBe("node-1");
      expect(repo.authenticate("wrong-token")).toBeNull();
      expect(repo.authenticate(raw.token_hash)).toBeNull();
      expect(repo.authenticate("")).toBeNull();

      repo.recordHello("node-1", { name: "laptop-pro", version: "0.9.0", runtimes: ["claude", "opencode"], now: 2_000 });
      expect(repo.get("node-1")).toEqual({
        id: "node-1",
        name: "laptop-pro",
        createdAt: 1_000,
        lastSeenAt: 2_000,
        version: "0.9.0",
        runtimes: ["claude", "opencode"],
      });

      expect(repo.remove("node-1")).toBe(true);
      expect(repo.authenticate(token)).toBeNull();
    } finally {
      db.close();
    }
  });
});

describe("emparejamiento de nodos y aislamiento de tokens/PINs", () => {
  test("PIN de nodo no empareja un móvil, ni un PIN de móvil empareja un nodo, y bloquea tras 5 fallos", async () => {
    const main = track(await startTestHub());
    const httpBase = deriveMainHttpUrl(main.hub.url);

    const clientPin = ((await main.client.request("pairing.info", {})) as { pin: string }).pin;
    const nodePin = ((await main.client.request("node.pair.create", {})) as { pin: string }).pin;

    // El PIN de cliente falla en POST /node/pair
    const wrongForNode = await fetch(`${httpBase}/node/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: clientPin, name: "laptop" }),
    });
    expect(wrongForNode.status).toBe(401);

    // El PIN de nodo falla en POST /pair
    const wrongForClient = await fetch(`${httpBase}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: nodePin }),
    });
    expect(wrongForClient.status).toBe(401);

    // El PIN de nodo funciona una sola vez en POST /node/pair
    const ok = await fetch(`${httpBase}/node/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: nodePin, name: "laptop" }),
    });
    expect(ok.status).toBe(200);
    const paired = (await ok.json()) as { nodeId: string; token: string };
    expect(paired.nodeId).toBeTruthy();
    expect(paired.token).toMatch(/^[0-9a-f]{64}$/);
    expect(paired.token).not.toBe(TOKEN);

    // Repetir el mismo PIN falla y tras 5 intentos fallidos seguidos (el canje anterior reinició el contador) devuelve 429.
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${httpBase}/node/pair`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin: "000000", name: "laptop" }),
      });
      expect(r.status).toBe(401);
    }
    const locked = await fetch(`${httpBase}/node/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "000000", name: "laptop" }),
    });
    expect(locked.status).toBe(429);
  });

  test("el token de nodo no vale en /ws y el token de cliente no vale en /node", async () => {
    const main = track(await startTestHub());
    const { pin } = (await main.client.request("node.pair.create", {})) as { pin: string };
    const { home } = tempHome();
    const cfg = await pairWithMain({ main: main.hub.url, pin, name: "laptop", home });

    // Token de nodo en /ws -> unauthorized
    const badClient = await HubClient.connect(main.hub.url);
    openClients.push(badClient);
    expect(await rejectionOf(badClient.request("hello", { token: cfg.token }))).toMatchObject({ code: "unauthorized" });

    // Token de cliente en /node -> cierre 4003
    const closeCode = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(deriveNodeWsUrl(main.hub.url));
      ws.addEventListener("open", () => {
        ws.send(JSON.stringify({ type: "node.hello", payload: { token: TOKEN, name: "spoof", runtimes: ["claude"] } }));
      });
      ws.addEventListener("close", (ev) => resolve(ev.code));
      ws.addEventListener("error", () => reject(new Error("ws error")));
    });
    expect(closeCode).toBe(4003);
  });

  test("pairWithMain guarda node.json con permisos 0600, parseNodePairArgs parsea CLI y el nodo escucha solo en 127.0.0.1", async () => {
    expect(parseNodePairArgs(["node", "pair", "ws://pc:7317/ws", "123456", "--name", "laptop"], "host")).toEqual({
      main: "ws://pc:7317/ws",
      pin: "123456",
      name: "laptop",
    });
    expect(parseNodePairArgs(["node", "pair", "ws://pc:7317/ws", "123456"], "fallback-host")).toEqual({
      main: "ws://pc:7317/ws",
      pin: "123456",
      name: "fallback-host",
    });
    expect(parseNodePairArgs([], "fallback")).toBeNull();

    const main = track(await startTestHub());
    const node = await startPairedNode(main, { name: "laptop", host: "0.0.0.0" });

    const cfgPath = nodeConfigPath(node.home);
    expect(existsSync(cfgPath)).toBe(true);
    expect(statSync(cfgPath).mode & 0o777).toBe(0o600);
    expect(loadNodeConfig(node.home)).toMatchObject({ main: main.hub.url, nodeId: node.nodeId, name: "laptop" });
    // Aunque se pidió 0.0.0.0, en modo nodo se queda en 127.0.0.1.
    expect(node.hub.nodeMode).toBe(true);
    expect(node.hub.server.hostname).toBe("127.0.0.1");
  });
});

describe("flujo extremo a extremo con dos hubs reales", () => {
  test("loose.list/runtimes, continuar en copia corriendo en el nodo, espejo con replay, offline y node_offline", async () => {
    const mainProject = tempHome().projectDir;
    const nodeProject = tempHome().projectDir;
    writeFileSync(join(nodeProject, "hello.ts"), "export const x = 1;\n");

    const main = track(
      await startTestHub({
        looseSources: {
          claude: fakeSource({
            runtime: "claude",
            sessions: [{ runtime: "claude", id: "main-1", title: "Local chat", projectDir: mainProject, updatedAt: 1_000, canFork: true }],
          }),
        },
      }),
    );

    const nodeRuntime = new FakeRuntime();
    const node = await startPairedNode(main, {
      name: "laptop",
      runtime: nodeRuntime,
      looseSources: {
        claude: fakeSource({
          runtime: "claude",
          sessions: [{ runtime: "claude", id: "lap-1", title: "Laptop work", projectDir: nodeProject, updatedAt: 2_000, canFork: true }],
          history: { "lap-1": { messages: [{ role: "user", text: "from laptop" }] } },
        }),
      },
    });

    // 1. nodes.list solo trae el nodo (el principal no sale).
    const nodes = (await main.client.request("nodes.list", {})) as NodeSummary[];
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ id: node.nodeId, name: "laptop", online: true, runtimes: ["claude"] });

    // 2. loose.list junta principal + nodo y marca las del nodo con nodeId.
    const loose = (await main.client.request("loose.list", {})) as LooseSession[];
    expect(loose.map((s) => ({ id: s.id, nodeId: s.nodeId }))).toEqual([
      { id: "lap-1", nodeId: node.nodeId },
      { id: "main-1", nodeId: undefined },
    ]);

    // loose.runtimes también agrega con nodeId?
    const runtimes = (await main.client.request("loose.runtimes", {})) as LooseRuntimeInfo[];
    expect(runtimes.map((r) => ({ runtime: r.runtime, nodeId: r.nodeId }))).toEqual([
      { runtime: "claude", nodeId: undefined },
      { runtime: "claude", nodeId: node.nodeId },
    ]);

    // loose.history y fs.files con nodeId se reenvían al nodo
    const looseHist = (await main.client.request("loose.history", { runtime: "claude", id: "lap-1", nodeId: node.nodeId })) as LooseHistory;
    expect(looseHist.messages[0]?.text).toBe("from laptop");
    const files = (await main.client.request("fs.files", { dir: nodeProject, query: "hello", nodeId: node.nodeId })) as { files: string[] };
    expect(files.files).toContain("hello.ts");

    // 3. Continuar en copia: el agente corre EN EL NODO, no en el principal.
    const started = (await main.client.request("loose.continue", {
      runtime: "claude",
      id: "lap-1",
      mode: "fork",
      text: "Check laptop code",
      nodeId: node.nodeId,
    })) as SessionSummary;
    expect(started.nodeId).toBe(node.nodeId);
    expect(started.title).toBe("Copy of Laptop work");
    expect(main.runtime.sessions).toHaveLength(0);
    expect(nodeRuntime.sessions).toHaveLength(1);
    expect(nodeRuntime.last.spec.projectDir).toBe(nodeProject);
    expect(nodeRuntime.last.spec.fork).toBe(true);
    expect(nodeRuntime.last.spec.resumeId).toBe("lap-1");

    // El agente del nodo responde y llega al cliente conectado solo al principal.
    nodeRuntime.last.reply("Read hello.ts from laptop!");
    const replyEv = await main.client.waitFor(
      "session.event",
      (p) => p.sessionId === started.id && p.event.kind === "text" && p.event.text === "Read hello.ts from laptop!",
    );
    expect(replyEv.seq).toBeGreaterThan(0);

    // sessions.list incluye el espejo con su nodeId.
    const sessionsList = (await main.client.request("sessions.list", {})) as SessionSummary[];
    expect(sessionsList.find((s) => s.id === started.id)?.nodeId).toBe(node.nodeId);

    // session.configure y session.changes se reenvían al nodo y actualizan el espejo.
    const configured = (await main.client.request("session.configure", { sessionId: started.id, effort: "high" })) as SessionSummary;
    expect(configured.effort).toBe("high");
    expect(configured.nodeId).toBe(node.nodeId);
    expect(nodeRuntime.last.configured.at(-1)?.effort).toBe("high");

    // SessionService del principal ignora los espejos: liveCount sigue siendo 0 y no deja manipularlo directo.
    expect(main.hub.sessions.liveCount).toBe(0);
    expect(() => main.hub.sessions.send(started.id, "direct", "steer")).toThrow();

    // Un cliente nuevo que reconecta recibe los eventos del espejo en el replay de hello.
    const lateClient = await HubClient.connect(main.hub.url);
    openClients.push(lateClient);
    await lateClient.request("hello", { token: TOKEN, lastSeq: 0 });
    const replayed = lateClient.received
      .filter((m) => m.type === "session.event")
      .map((m) => (m.payload as { sessionId: string; event: { kind: string; text?: string } }))
      .filter((p) => p.sessionId === started.id);
    expect(replayed.some((p) => p.event.kind === "user_message" && p.event.text === "Check laptop code")).toBe(true);
    expect(replayed.some((p) => p.event.kind === "text" && p.event.text === "Read hello.ts from laptop!")).toBe(true);

    // 4. Apagamos el nodo: pasa a offline, el historial sigue leyéndose del principal y escribir da node_offline.
    const sinceIdx = main.client.received.length;
    await node.hub.close();
    await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === node.nodeId && !n.online), 5_000, sinceIdx);

    const history = (await main.client.request("session.history", { sessionId: started.id })) as { event: { kind: string; text?: string } }[];
    expect(history.some((e) => e.event.kind === "text" && e.event.text === "Read hello.ts from laptop!")).toBe(true);

    const err = await rejectionOf(main.client.request("session.send", { sessionId: started.id, text: "Are you there?" }));
    expect(err).toMatchObject({
      code: "node_offline",
      message: "laptop is offline. The conversation continues when it reconnects.",
    });
  });

  test("permisos y preguntas de ida y vuelta desde el agente del nodo (con nombre de máquina y replay en hello)", async () => {
    const main = track(await startTestHub());
    const nodeRuntime = new FakeRuntime();
    const node = await startPairedNode(main, { name: "laptop", runtime: nodeRuntime });

    const started = (await main.client.request("session.start", {
      personaId: "loose-claude",
      projectDir: node.projectDir,
      text: "Run tests",
      nodeId: node.nodeId,
    })) as SessionSummary;
    await main.client.waitFor("session.event", (p) => p.sessionId === started.id && p.event.kind === "user_message");

    // El agente en el nodo pide permiso.
    const permPromise = nodeRuntime.last.ask("Bash", { command: "bun test" }, "perm-laptop-1");
    const permEv = await main.client.waitFor("permission.requested", (p) => p.requestId === "perm-laptop-1");
    expect(permEv.description).toContain("Claude Code on laptop wants to run");

    // Aparece en permissions.list y en el replay de un cliente nuevo al hacer hello.
    const listed = (await main.client.request("permissions.list", {})) as PermissionRequest[];
    expect(listed.some((p) => p.requestId === "perm-laptop-1" && p.description?.includes("laptop"))).toBe(true);

    const lateClient = await HubClient.connect(main.hub.url);
    openClients.push(lateClient);
    await lateClient.request("hello", { token: TOKEN });
    const replayedPerm = lateClient.received.find(
      (m) => m.type === "permission.requested" && (m.payload as PermissionRequest).requestId === "perm-laptop-1",
    );
    expect(replayedPerm).toBeDefined();

    // El usuario aprueba desde el cliente conectado al principal -> llega al agente del nodo.
    await main.client.request("permission.respond", { requestId: "perm-laptop-1", decision: "allow" });
    expect(await permPromise).toMatchObject({ behavior: "allow" });
    await main.client.waitFor("permission.resolved", (p) => p.requestId === "perm-laptop-1" && p.decision === "allow");
    expect(((await main.client.request("permissions.list", {})) as PermissionRequest[]).some((p) => p.requestId === "perm-laptop-1")).toBe(false);

    // Preguntas (AskUserQuestion) de ida y vuelta desde el nodo.
    const qPromise = nodeRuntime.last.cb.askQuestions!(
      {
        source: "ask",
        title: "Choose strategy",
        questions: [{ id: "q1", title: "Which mode?", options: [{ id: "fast", text: "Fast" }] }],
      },
      new AbortController().signal,
    );
    const qSet = await main.client.waitFor("questions.changed", (q) => q.sessionId === started.id && q.status === "pending");
    const qList = (await main.client.request("questions.list", { sessionId: started.id })) as QuestionSet[];
    expect(qList.some((q) => q.id === qSet.id)).toBe(true);

    const answered = (await main.client.request("questions.answer", {
      setId: qSet.id,
      answers: { q1: { options: ["fast"], note: "" } },
    })) as QuestionSet;
    expect(answered.status).toBe("answered");
    expect(await qPromise).toEqual({ q1: { options: ["fast"], note: "" } });
  });

  test("lista blanca del nodo rechaza tipos prohibidos con forbidden", async () => {
    const dispatched: string[] = [];
    const receivedFrames: unknown[] = [];
    let clientWs: WebSocket | undefined;

    const fakeServer = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(req, srv) {
        if (srv.upgrade(req)) return undefined;
        return new Response("no", { status: 404 });
      },
      websocket: {
        message(ws, raw) {
          const msg = JSON.parse(String(raw));
          receivedFrames.push(msg);
          if (msg.type === "node.hello") {
            ws.send(JSON.stringify({ type: "node.welcome", payload: { nodeId: "n1", hubVersion: "0.29.0" } }));
            // Mandamos una prohibida y una permitida.
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-bad-1", type: "personas.list", payload: {} } }));
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-bad-2", type: "card.create", payload: {} } }));
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-bad-3", type: "terminal.open", payload: {} } }));
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-bad-4", type: "github.repos", payload: {} } }));
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-bad-5", type: "routines.list", payload: {} } }));
            ws.send(JSON.stringify({ type: "node.call", payload: { id: "c-ok", type: "loose.list", payload: {} } }));
          }
        },
      },
    });

    const { createHubBus } = await import("../src/hub-events.ts");
    const link = new NodeLink({
      url: `ws://127.0.0.1:${fakeServer.port}/node`,
      token: "tok",
      name: "laptop",
      version: "0.1.0",
      runtimes: () => ["claude"],
      dispatch: async (type) => {
        dispatched.push(type);
        return [];
      },
      bus: createHubBus(),
      createWebSocket: (u) => (clientWs = new WebSocket(u)),
    });
    link.start();

    try {
      // Espera a recibir las 6 respuestas.
      for (let i = 0; i < 50; i++) {
        const results = receivedFrames.filter((f) => (f as { type: string }).type === "node.result");
        if (results.length >= 6) break;
        await Bun.sleep(20);
      }
      const results = receivedFrames
        .filter((f) => (f as { type: string }).type === "node.result")
        .map((f) => (f as { payload: { replyTo: string; error?: { code: string }; result?: unknown } }).payload);

      for (const id of ["c-bad-1", "c-bad-2", "c-bad-3", "c-bad-4", "c-bad-5"]) {
        expect(results.find((r) => r.replyTo === id)?.error?.code).toBe("forbidden");
      }
      expect(results.find((r) => r.replyTo === "c-ok")?.result).toEqual([]);
      expect(dispatched).toEqual(["loose.list"]);
      expect(NODE_ALLOWED_CALLS.has("personas.list")).toBe(false);
      expect(NODE_ALLOWED_CALLS.has("terminal.open")).toBe(false);
    } finally {
      link.stop();
      clientWs?.close();
      await fakeServer.stop(true);
    }
  });

  test("loose.list omite un nodo lento que vence el timeout y emite un notice", async () => {
    const mainProject = tempHome().projectDir;
    const main = track(
      await startTestHub({
        nodes: { fanoutTimeoutMs: 120 },
        looseSources: {
          claude: fakeSource({
            runtime: "claude",
            sessions: [{ runtime: "claude", id: "main-fast", title: "Fast local", projectDir: mainProject, updatedAt: 1_000, canFork: true }],
          }),
        },
      }),
    );

    await startPairedNode(main, {
      name: "slow-laptop",
      looseSources: {
        claude: fakeSource({
          runtime: "claude",
          delayMs: 400,
          sessions: [{ runtime: "claude", id: "slow-1", title: "Too slow", projectDir: mainProject, updatedAt: 2_000, canFork: true }],
        }),
      },
    });

    const list = (await main.client.request("loose.list", {})) as LooseSession[];
    expect(list.map((s) => s.id)).toEqual(["main-fast"]);

    const notice = await main.client.waitFor("notice", (n) => n.level === "warning" && n.message.includes("slow-laptop"));
    expect(notice.message).toContain("slow-laptop");
  });

  test("reconexión automática del nodo cuando el principal se reinicia y revocación con node.remove", async () => {
    const mainDirs = tempHome();
    const dbPath = join(mainDirs.home, "main.sqlite");
    const main1 = track(await startTestHub({ reuse: { dbPath, dirs: mainDirs } }));
    const mainPort = main1.hub.server.port!;

    const node = await startPairedNode(main1, {
      name: "laptop",
      heartbeatMs: 200,
      initialReconnectMs: 50,
      maxReconnectMs: 100,
    });

    // Cerramos el principal: el nodo queda reintentando reconectar.
    main1.client.close();
    await main1.hub.close();
    openHubs.splice(openHubs.indexOf(main1), 1);

    // Volvemos a arrancar el principal en el mismo puerto y misma DB.
    const { createHub } = await import("../src/app.ts");
    const { TokenStore } = await import("../src/api/token-store.ts");
    const main2Hub = createHub({
      dbPath,
      personasDir: mainDirs.personasDir,
      host: "127.0.0.1",
      port: mainPort,
      maxConcurrentSessions: 2,
      minFreeMemoryMb: 1024,
      runtime: new FakeRuntime(),
      tokens: TokenStore.fixed(TOKEN),
      memoryProbe: () => 8192,
      looseSources: {},
    });
    const client2 = await HubClient.connect(main2Hub.url);
    await client2.request("hello", { token: TOKEN });
    const main2 = track({ hub: main2Hub, runtime: new FakeRuntime(), client: client2, browser: main1.browser, ...mainDirs });

    // El nodo reconecta solo y vuelve a online en nodes.list.
    await main2.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === node.nodeId && n.online), 5_000);

    // node.remove revoca el nodo, cierra su conexión y emite nodes.changed vacío.
    const sinceRemove = main2.client.received.length;
    await main2.client.request("node.remove", { nodeId: node.nodeId });
    const afterRemove = await main2.client.waitFor("nodes.changed", (list) => list.length === 0, 5_000, sinceRemove);
    expect(afterRemove).toEqual([]);
  });

  test("presencia por latido: sin latido tras offlineAfterMs pasa a offline; y los espejos no se tocan en markOrphansStopped ni en SessionService", async () => {
    const db = openDatabase(":memory:");
    try {
      const repo = new SessionRepository(db);
      const base = {
        personaId: "loose-claude",
        kind: "loose" as const,
        runtime: "claude",
        projectDir: "/tmp",
        title: "t",
        state: "idle" as const,
        runtimeSessionId: null,
        parentSessionId: null,
        model: "default",
        effort: null,
        permissionMode: "default" as const,
        createdAt: 1,
        updatedAt: 1,
      };
      repo.insert({ ...base, id: "local-1" });
      repo.insert({ ...base, id: "mirror-1", nodeId: "node-1" });

      // Al arrancar el hub, solo las sesiones locales pasan a stopped; el espejo conserva su estado.
      expect(repo.markOrphansStopped(10)).toBe(1);
      expect(repo.get("local-1")?.state).toBe("stopped");
      expect(repo.get("mirror-1")?.state).toBe("idle");
    } finally {
      db.close();
    }

    // Presencia por latido: si un nodo deja de enviar node.ping, pasa a offline tras offlineAfterMs.
    const main = track(await startTestHub({ nodes: { offlineAfterMs: 120, heartbeatCheckMs: 40 } }));
    const { pin } = (await main.client.request("node.pair.create", {})) as { pin: string };
    const { home } = tempHome();
    const cfg = await pairWithMain({ main: main.hub.url, pin, name: "silent-node", home });

    const silentWs = new WebSocket(deriveNodeWsUrl(main.hub.url));
    try {
      await new Promise<void>((resolve, reject) => {
        silentWs.addEventListener("open", () => {
          silentWs.send(JSON.stringify({ type: "node.hello", payload: { token: cfg.token, name: "silent-node", runtimes: ["claude"] } }));
          resolve();
        });
        silentWs.addEventListener("error", () => reject(new Error("ws error")));
      });
      await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === cfg.nodeId && n.online));
      const sinceOnline = main.client.received.length;
      // Sin enviar node.ping, el principal lo marca offline automáticamente.
      await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === cfg.nodeId && !n.online), 2_000, sinceOnline);
    } finally {
      silentWs.close();
    }
  });
});

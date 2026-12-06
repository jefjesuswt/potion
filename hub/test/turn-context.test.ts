import { PROTOCOL_VERSION } from "../src/protocol/index.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { HubClient } from "../src/client/hub-client.ts";
import { pairWithMain } from "../src/nodes/node-pairing.ts";
import { contextLine, withContextLine } from "../src/protocol/turn-origin.ts";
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
const start = async (opts?: Parameters<typeof startTestHub>[0]) => {
  const h = await startTestHub(opts);
  openHubs.push(h);
  return h;
};
/** Cliente con hello que declara su plataforma (0051 §2). */
async function helloClient(url: string, client?: "android" | "desktop") {
  const c = await HubClient.connect(url);
  openClients.push(c);
  await c.request("hello", client ? { token: TOKEN, client } : { token: TOKEN });
  return c;
}

describe("contextLine", () => {
  test("compone la línea de origen y deja el texto intacto sin origin", () => {
    expect(contextLine({ client: "android", foreground: true })).toBe("[desde: Android, en primer plano]");
    expect(contextLine({ client: "android", foreground: false })).toBe("[desde: Android, en segundo plano]");
    expect(contextLine({ client: "desktop", foreground: true })).toBe("[desde: Escritorio, en primer plano]");
    expect(contextLine({ client: "desktop", foreground: false })).toBe("[desde: Escritorio, en segundo plano]");
    expect(contextLine(undefined)).toBeNull();
    expect(withContextLine("hola", undefined)).toBe("hola");
    expect(withContextLine("hola", { client: "desktop", foreground: false })).toBe("[desde: Escritorio, en segundo plano]\nhola");
  });
});

describe("cliente de origen (0051 §2, estados 5-9)", () => {
  test("estado 5: Android en primer plano añade la línea al runtime sin tocar user_message.text", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir, text: "revisa el feature map" })) as { id: string };
    expect(runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano]\nrevisa el feature map", mode: "steer" }]);
    const history = (await android.request("session.history", { sessionId: s.id })) as {
      event: { kind: string; text?: string; origin?: unknown };
    }[];
    const user = history.find((h) => h.event.kind === "user_message")!;
    expect(user.event.text).toBe("revisa el feature map");
    expect(user.event.origin).toEqual({ client: "android", foreground: true });
  });

  test("estado 6: escritorio en segundo plano sale en la línea", async () => {
    const { hub, runtime, projectDir } = await start();
    const desktop = await helloClient(hub.url, "desktop");
    await desktop.request("client.presence", { foreground: false });
    const s = (await desktop.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await desktop.request("session.send", { sessionId: s.id, text: "sigue", mode: "steer" });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "[desde: Escritorio, en segundo plano]\nsigue", mode: "steer" });
  });

  test("estado 7: sin hello.client no hay línea y el texto llega tal cual", async () => {
    const { hub, runtime, projectDir } = await start();
    const plain = await helloClient(hub.url);
    const s = (await plain.request("session.start", { personaId: "kai", projectDir, text: "hola" })) as { id: string };
    expect(runtime.last.sent).toEqual([{ text: "hola", mode: "steer" }]);
    const history = (await plain.request("session.history", { sessionId: s.id })) as {
      event: { kind: string; origin?: unknown };
    }[];
    expect(history.find((h) => h.event.kind === "user_message")!.event.origin).toBeUndefined();
  });

  test("el origin que manda un cliente se sobrescribe con el de su conexión", async () => {
    const { hub, runtime, projectDir } = await start();
    const plain = await helloClient(hub.url);
    const s = (await plain.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await plain.request("session.send", {
      sessionId: s.id,
      text: "intento",
      mode: "steer",
      origin: { client: "android", foreground: true },
    });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "intento", mode: "steer" });
  });

  test("estado 8: la sesión encolada conserva el origen y lo usa en su primer turno", async () => {
    const { hub, projectDir } = await start({ maxConcurrentSessions: 1 });
    const android = await helloClient(hub.url, "android");
    const first = (await android.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const second = (await android.request("session.start", { personaId: "kai", projectDir, text: "espero turno" })) as {
      id: string;
      state: string;
    };
    expect(second.state).toBe("queued");
    await android.request("session.stop", { sessionId: first.id });
    await android.waitFor("session.status", (p) => p.sessionId === second.id && p.state === "running");
    const node = openHubs.at(-1)!;
    expect(node.runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano]\nespero turno", mode: "steer" }]);
    const history = (await android.request("session.history", { sessionId: second.id })) as {
      event: { kind: string; text?: string; origin?: unknown };
    }[];
    const users = history.filter((h) => h.event.kind === "user_message");
    expect(users.map((h) => h.event.text)).toEqual(["espero turno"]);
    expect(users[0]!.event.origin).toEqual({ client: "android", foreground: true });
  });

  test("interrupt con texto lleva la línea de origen de su conexión", async () => {
    const { hub, runtime, projectDir } = await start();
    const desktop = await helloClient(hub.url, "desktop");
    const s = (await desktop.request("session.start", { personaId: "kai", projectDir, text: "tarea larga" })) as { id: string };
    await desktop.request("session.interrupt", { sessionId: s.id, text: "para y di hola" });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "[desde: Escritorio, en primer plano]\npara y di hola", mode: "steer" });
  });

  test("el welcome trae protocolVersion (PROTOCOL_VERSION), hubVersion por compatibilidad y capabilities", async () => {
    const { hub } = await start();
    const c = await helloClient(hub.url, "android");
    const welcome = await c.waitFor("welcome");
    expect(welcome.hubVersion).toBeString();
    expect(welcome.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(welcome.capabilities).toBeArray();
  });

  test("un hello con client desconocido se rechaza", async () => {
    const { hub } = await start();
    const c = await HubClient.connect(hub.url);
    openClients.push(c);
    expect(await rejectionOf(c.request("hello", { token: TOKEN, client: "watch" }))).toMatchObject({ code: "unauthorized" });
    c.close();
  });

describe("dictado por voz (0051 §3, estado 14)", () => {
  test("session.send con source voice añade · dictado y guarda source en user_message", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await android.request("session.send", { sessionId: s.id, text: "revisa el feature map", mode: "steer", source: "voice" });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "[desde: Android, en primer plano · dictado]\nrevisa el feature map", mode: "steer" });
    const history = (await android.request("session.history", { sessionId: s.id })) as {
      event: { kind: string; text?: string; source?: string; origin?: unknown };
    }[];
    const user = history.filter((h) => h.event.kind === "user_message").at(-1)!;
    expect(user.event.text).toBe("revisa el feature map");
    expect(user.event.source).toBe("voice");
    expect(user.event.origin).toEqual({ client: "android", foreground: true });
  });

  test("session.start con source voice marca el primer turno", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir, text: "check the feature map", source: "voice" })) as {
      id: string;
    };
    expect(runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano · dictado]\ncheck the feature map", mode: "steer" }]);
    const history = (await android.request("session.history", { sessionId: s.id })) as {
      event: { kind: string; source?: string };
    }[];
    expect(history.find((h) => h.event.kind === "user_message")!.event.source).toBe("voice");
  });

  test("sin source no hay · dictado (cliente viejo)", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await android.request("session.send", { sessionId: s.id, text: "hola", mode: "steer" });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "[desde: Android, en primer plano]\nhola", mode: "steer" });
    const history = (await android.request("session.history", { sessionId: s.id })) as {
      event: { kind: string; source?: string };
    }[];
    expect(history.find((h) => h.event.kind === "user_message")!.event.source).toBeUndefined();
  });

  test("interrupt con source voice lleva dictado", async () => {
    const { hub, runtime, projectDir } = await start();
    const android = await helloClient(hub.url, "android");
    const s = (await android.request("session.start", { personaId: "kai", projectDir, text: "tarea larga" })) as { id: string };
    await android.request("session.interrupt", { sessionId: s.id, text: "para ya", source: "voice" });
    expect(runtime.last.sent.at(-1)).toEqual({ text: "[desde: Android, en primer plano · dictado]\npara ya", mode: "steer" });
  });

  test("la sesión encolada conserva el source de voz en su primer turno", async () => {
    const { hub, projectDir } = await start({ maxConcurrentSessions: 1 });
    const android = await helloClient(hub.url, "android");
    const first = (await android.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const second = (await android.request("session.start", { personaId: "kai", projectDir, text: "dictado en cola", source: "voice" })) as {
      id: string;
      state: string;
    };
    expect(second.state).toBe("queued");
    await android.request("session.stop", { sessionId: first.id });
    await android.waitFor("session.status", (p) => p.sessionId === second.id && p.state === "running");
    const node = openHubs.at(-1)!;
    expect(node.runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano · dictado]\ndictado en cola", mode: "steer" }]);
  });

  test("el welcome anuncia la capacidad voice", async () => {
    const { hub } = await start();
    const c = await helloClient(hub.url, "android");
    const welcome = await c.waitFor("welcome");
    expect(welcome.capabilities).toContain("voice");
  });

  test("el nodo usa el source reenviado y añade dictado una sola vez", async () => {
    const main = await start();
    const { pin } = (await main.client.request("node.pair.create", {})) as { pin: string };
    const dirs = tempHome();
    const cfg = await pairWithMain({ main: main.hub.url, pin, name: "laptop", home: dirs.home });
    const node = await startTestHub({
      reuse: { dbPath: ":memory:", dirs },
      nodeTimings: { heartbeatMs: 500, initialReconnectMs: 50, maxReconnectMs: 200 },
      authenticate: false,
    });
    openHubs.push(node);
    await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === cfg.nodeId && n.online));
    const android = await helloClient(main.hub.url, "android");
    const s = (await android.request("session.start", {
      personaId: "kai",
      projectDir: node.projectDir,
      nodeId: cfg.nodeId,
      text: "hola nodo",
      source: "voice",
    })) as { id: string };
    expect(s.id).toBeString();
    expect(node.runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano · dictado]\nhola nodo", mode: "steer" }]);
  });
});

  test("estado 9: el principal reenvía el origin por node.call y el nodo añade la línea una sola vez", async () => {
    const main = await start();
    const { pin } = (await main.client.request("node.pair.create", {})) as { pin: string };
    const dirs = tempHome();
    const cfg = await pairWithMain({ main: main.hub.url, pin, name: "laptop", home: dirs.home });
    const node = await startTestHub({
      reuse: { dbPath: ":memory:", dirs },
      nodeTimings: { heartbeatMs: 500, initialReconnectMs: 50, maxReconnectMs: 200 },
      authenticate: false,
    });
    openHubs.push(node);
    await main.client.waitFor("nodes.changed", (list) => list.some((n) => n.id === cfg.nodeId && n.online));
    const android = await helloClient(main.hub.url, "android");
    const s = (await android.request("session.start", {
      personaId: "kai",
      projectDir: node.projectDir,
      nodeId: cfg.nodeId,
      text: "hola nodo",
    })) as { id: string };
    expect(s.id).toBeString();
    expect(node.runtime.last.sent).toEqual([{ text: "[desde: Android, en primer plano]\nhola nodo", mode: "steer" }]);
  });
});

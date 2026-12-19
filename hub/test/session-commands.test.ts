import { afterEach, describe, expect, test } from "bun:test";
import type { SessionSummary, SlashCommand } from "../src/protocol/index.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, TOKEN } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const COMMANDS: SlashCommand[] = [
  { name: "compact", description: "Summarize the conversation to free context", source: "builtin" },
  { name: "review", description: "Project review command", source: "project" },
  { name: "caveman", description: "Talk short", source: "skill" },
  { name: "ponytail:review", description: "Plugin review", source: "plugin" },
];

/** Cliente con `hello.client: "android"`: el hub añade la línea `[desde: …]` a los turnos normales. */
async function startAndroid() {
  const hub = await startTestHub({ runtime: new FakeRuntime({ commands: COMMANDS }), authenticate: false });
  current = hub;
  await hub.client.request("hello", { token: TOKEN, client: "android" });
  const session = (await hub.client.request("session.start", { personaId: "kai", projectDir: hub.projectDir })) as SessionSummary;
  hub.runtime.last.cb.onCommands?.(COMMANDS);
  return { ...hub, session };
}

describe("comandos de barra desde la app", () => {
  test("un integrado, una skill, un comando de proyecto y uno de plugin llegan como comando, no como texto", async () => {
    const { client, runtime, session } = await startAndroid();
    for (const text of ["/compact", "/caveman", "/review arregla el bug", "/ponytail:review el diff"]) {
      await client.request("session.send", { sessionId: session.id, text, mode: "steer" });
      expect(runtime.last.sent.at(-1)!.text).toBe(text);
    }
  });

  test("el primer mensaje de una sesión nueva también va como comando", async () => {
    const { client, runtime, projectDir } = await startAndroid();
    await client.request("session.start", { personaId: "kai", projectDir, text: "/compact" });
    expect(runtime.last.sent.at(-1)!.text).toBe("/compact");
  });

  test("el texto normal conserva la línea de origen de la app", async () => {
    const { client, runtime, session } = await startAndroid();
    await client.request("session.send", { sessionId: session.id, text: "hola", mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe("[desde: Android, en primer plano]\nhola");
    await client.request("session.send", { sessionId: session.id, text: "/tmp es una carpeta", mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe("[desde: Android, en primer plano]\n/tmp es una carpeta");
  });

  test("en una sesión Claude parada, /tmp es una carpeta va como texto y no como comando", async () => {
    const { client, runtime, session } = await startAndroid();
    await client.request("session.stop", { sessionId: session.id });
    const before = runtime.sessions.length;
    await client.request("session.send", { sessionId: session.id, text: "/tmp es una carpeta", mode: "steer" });
    expect(runtime.sessions.length).toBe(before + 1);
    expect(runtime.last.sent.at(-1)!.text).toBe("[desde: Android, en primer plano]\n/tmp es una carpeta");
  });

  test("el historial marca los comandos y no la prosa", async () => {
    const { client, session } = await startAndroid();
    await client.request("session.send", { sessionId: session.id, text: "/compact", mode: "steer" });
    await client.request("session.send", { sessionId: session.id, text: "/tmp es una carpeta", mode: "steer" });
    type Msg = { event: { kind: string; text?: string; command?: string } };
    const history = (await client.request("session.history", { sessionId: session.id })) as Msg[];
    const users = history.filter((e) => e.event.kind === "user_message").map((e) => e.event);
    expect(users[0]).toMatchObject({ text: "/compact", command: "compact" });
    expect(users[1]!.command).toBeUndefined();
  });

  test("un comando que el runtime no tiene se rechaza con un error claro y no se guarda", async () => {
    const { client, runtime, session } = await startAndroid();
    expect(await rejectionOf(client.request("session.send", { sessionId: session.id, text: "/nope", mode: "steer" }))).toMatchObject({
      code: "invalid",
      message: expect.stringContaining("/nope"),
    });
    expect(runtime.last.sent).toEqual([]);
    type Msg = { event: { kind: string; text?: string } };
    const history = (await client.request("session.history", { sessionId: session.id })) as Msg[];
    expect(history.some((e) => e.event.kind === "user_message" && e.event.text === "/nope")).toBe(false);
  });

  test("un comando desconocido en una sesión parada no la reanuda antes de dar el error", async () => {
    const opencode = new FakeRuntime({ commands: COMMANDS });
    const hub = await startTestHub({ runtime: new FakeRuntime({ commands: COMMANDS }), extraRuntimes: { opencode }, authenticate: false });
    current = hub;
    await hub.client.request("hello", { token: TOKEN, client: "android" });
    const session = (await hub.client.request("session.start", { personaId: "rex", projectDir: hub.projectDir })) as SessionSummary;
    await hub.client.request("session.stop", { sessionId: session.id });
    const before = opencode.sessions.length;
    expect(await rejectionOf(hub.client.request("session.send", { sessionId: session.id, text: "/nope", mode: "steer" }))).toMatchObject({ code: "invalid" });
    expect(opencode.sessions.length).toBe(before);
  });

  test("un comando de terminal se rechaza en Claude parado sin reanudar", async () => {
    const { client, runtime, session } = await startAndroid();
    await client.request("session.stop", { sessionId: session.id });
    const before = runtime.sessions.length;
    expect(await rejectionOf(client.request("session.send", { sessionId: session.id, text: "/doctor", mode: "steer" }))).toMatchObject({ code: "invalid", message: expect.stringContaining("/doctor") });
    expect(runtime.sessions.length).toBe(before);
  });

  test("un comando desconocido como primer mensaje no crea la sesión ni lanza el runtime", async () => {
    const opencode = new FakeRuntime({ commands: COMMANDS });
    const hub = await startTestHub({ extraRuntimes: { opencode }, authenticate: false });
    current = hub;
    await hub.client.request("hello", { token: TOKEN, client: "android" });
    expect(await rejectionOf(hub.client.request("session.start", { personaId: "rex", projectDir: hub.projectDir, text: "/nope" }))).toMatchObject({ code: "invalid" });
    expect(opencode.sessions.length).toBe(0);
    expect(await hub.client.request("sessions.list", {})).toEqual([]);
  });


  test("un comando de prompt en medio del texto va como prosa normal, con su línea de origen y sin command", async () => {
    const { client, runtime, session } = await startAndroid();
    const text = "Revisa esto /caveman con calma";
    await client.request("session.send", { sessionId: session.id, text, mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe(`[desde: Android, en primer plano]\n${text}`);
    await client.request("session.send", { sessionId: session.id, text: "usa /nope por favor", mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe("[desde: Android, en primer plano]\nusa /nope por favor");
    type Msg = { event: { kind: string; text?: string; command?: string } };
    const history = (await client.request("session.history", { sessionId: session.id })) as Msg[];
    const users = history.filter((e) => e.event.kind === "user_message").map((e) => e.event);
    expect(users[0]).toMatchObject({ text });
    expect(users[0]!.command).toBeUndefined();
    expect(users[1]).toMatchObject({ text: "usa /nope por favor" });
    expect(users[1]!.command).toBeUndefined();
  });


  test("un integrado al inicio con argumentos es comando; el mismo a mitad es prosa", async () => {
    const { client, runtime, session } = await startAndroid();
    const leading = "/compact focus on the tests";
    await client.request("session.send", { sessionId: session.id, text: leading, mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe(leading);
    const mid = "texto /compact focus on the tests";
    await client.request("session.send", { sessionId: session.id, text: mid, mode: "steer" });
    expect(runtime.last.sent.at(-1)!.text).toBe(`[desde: Android, en primer plano]\n${mid}`);
    type Msg = { event: { kind: string; text?: string; command?: string } };
    const history = (await client.request("session.history", { sessionId: session.id })) as Msg[];
    const users = history.filter((e) => e.event.kind === "user_message").map((e) => e.event);
    expect(users[0]).toMatchObject({ text: leading, command: "compact" });
    expect(users[1]).toMatchObject({ text: mid });
    expect(users[1]!.command).toBeUndefined();
  });

  test("session.commands devuelve la lista viva de la sesión, no la del disco", async () => {
    const { client, runtime, session } = await startAndroid();
    const live: SlashCommand[] = [{ name: "live-only", description: "solo viva", source: "command" }];
    runtime.last.cb.onCommands?.(live);
    expect(await client.request("session.commands", { sessionId: session.id })).toEqual(live);
  });
});

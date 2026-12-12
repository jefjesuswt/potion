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

  test("session.commands devuelve la lista de esa sesión, con su origen", async () => {
    const { client, session } = await startAndroid();
    expect(await client.request("session.commands", { sessionId: session.id })).toEqual(COMMANDS);
  });
});

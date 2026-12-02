import { afterEach, describe, expect, test } from "bun:test";
import { HubClient } from "../src/client/hub-client.ts";
import { startTestHub, TOKEN } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
const start = async (opts?: Parameters<typeof startTestHub>[0]) => (current = await startTestHub(opts));
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("auth", () => {
  test("sin hello no se puede pedir nada; token malo cierra la conexión", async () => {
    const { hub } = await start();
    const anon = await HubClient.connect(hub.url);
    expect(await rejectionOf(anon.request("personas.list"))).toMatchObject({ code: "unauthorized" });
    expect(await rejectionOf(anon.request("hello", { token: "malo" }))).toMatchObject({ code: "unauthorized" });
    anon.close();
  });

  test("welcome trae el último seq y la cuota", async () => {
    const { client } = await start();
    const welcome = await client.waitFor("welcome");
    expect(welcome.lastSeq).toBe(0);
    expect(welcome.potionVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(welcome.quota).toBeNull();
  });
});

describe("sesiones", () => {
  test("arranca con la persona correcta y su soul en el prompt; el texto inicial se envía como steer", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "hola" })) as { id: string; state: string };
    expect(s.state).toBe("running");
    expect(runtime.last.spec.persona.id).toBe("kai");
    expect(runtime.last.spec.systemPromptAppend).toContain("Eres Kai");
    expect(runtime.last.sent).toEqual([{ text: "hola", mode: "steer" }]);
    const echo = await client.waitFor("session.event", (e) => e.event.kind === "user_message");
    expect(echo.seq).toBeGreaterThan(0);
  });

  test("respuesta, fin de turno y vuelta a idle; el historial guarda lo persistente", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "hola" })) as { id: string };
    runtime.last.reply("¡buenas!");
    await client.waitFor("session.status", (p) => p.sessionId === s.id && p.state === "idle");
    const history = (await client.request("session.history", { sessionId: s.id })) as { event: { kind: string } }[];
    expect(history.map((h) => h.event.kind)).toEqual(["user_message", "text", "turn_end"]);
  });

  test("un steer que el runtime atiende en un turno nuevo, tras el turn_end, devuelve la sesión a running", async () => {
    // El SDK no mete el steer en una respuesta de solo texto: termina ese turno y abre otro sin avisar.
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "un poema largo" })) as { id: string };
    await client.request("session.send", { sessionId: s.id, text: "mejor di hola", mode: "steer" });
    runtime.last.reply("verso 1…");
    await client.waitFor("session.status", (p) => p.sessionId === s.id && p.state === "idle");
    runtime.last.cb.onEvent({ kind: "text_delta", messageId: "m2", delta: "ho" });
    await client.waitFor("session.status", (p) => p.sessionId === s.id && p.state === "running");
    const list = (await client.request("sessions.list", {})) as { id: string; state: string }[];
    expect(list.find((x) => x.id === s.id)?.state).toBe("running");
  });

  test("steer y queue llegan al runtime con su modo; interrupt corta y reenvía el texto", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "tarea larga" })) as { id: string };
    await client.request("session.send", { sessionId: s.id, text: "cambia de plan", mode: "steer" });
    await client.request("session.send", { sessionId: s.id, text: "luego esto", mode: "queue" });
    await client.request("session.interrupt", { sessionId: s.id, text: "para y di hola" });
    expect(runtime.last.interrupted).toBe(1);
    expect(runtime.last.sent.map((m) => m.mode)).toEqual(["steer", "steer", "queue", "steer"]);
  });

  test("interrupt con texto: el mensaje nuevo sale después del cierre del turno cortado, y la sesión queda running", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "tarea larga" })) as { id: string };
    await client.request("session.interrupt", { sessionId: s.id, text: "otra cosa" });
    const kinds = client.received
      .filter((m) => m.type === "session.event")
      .map((m) => (m.payload as { event: { kind: string; outcome?: string } }).event)
      .map((e) => e.outcome ?? e.kind);
    expect(kinds).toEqual(["user_message", "interrupted", "user_message"]);
    expect(runtime.last.sent.at(-1)).toEqual({ text: "otra cosa", mode: "steer" });
    const [state] = (await client.request("sessions.list")) as { state: string }[];
    expect(state!.state).toBe("running");
  });

  test("dos sesiones de la misma persona son independientes", async () => {
    const { client, runtime, projectDir } = await start();
    await client.request("session.start", { personaId: "kai", projectDir });
    await client.request("session.start", { personaId: "kai", projectDir });
    expect(runtime.sessions.length).toBe(2);
    expect(runtime.sessions[0]!.spec.resumeId).toBeUndefined();
    expect(runtime.sessions[1]!.spec.resumeId).toBeUndefined();
    const list = (await client.request("sessions.list", { personaId: "kai" })) as unknown[];
    expect(list.length).toBe(2);
  });

  test("límite de concurrencia: la segunda sesión queda en cola en vez de fallar (ver board.test.ts)", async () => {
    const { client, projectDir } = await start({ maxConcurrentSessions: 1 });
    await client.request("session.start", { personaId: "kai", projectDir, text: "trabaja" });
    const second = (await client.request("session.start", { personaId: "kai", projectDir })) as { state: string };
    expect(second.state).toBe("queued");
  });

  test("en cola: tu primer mensaje se ve en el historial ya, y al arrancar se entrega una sola vez", async () => {
    const { client, runtime, projectDir } = await start({ maxConcurrentSessions: 1 });
    const first = (await client.request("session.start", { personaId: "kai", projectDir, text: "trabaja" })) as { id: string };
    const second = (await client.request("session.start", { personaId: "kai", projectDir, text: "espero turno" })) as { id: string; state: string };
    expect(second.state).toBe("queued");
    const userTexts = async (id: string) =>
      ((await client.request("session.history", { sessionId: id })) as { event: { kind: string; text?: string } }[])
        .filter((e) => e.event.kind === "user_message").map((e) => e.event.text);
    expect(await userTexts(second.id)).toEqual(["espero turno"]);
    await client.request("session.stop", { sessionId: first.id });
    await Bun.sleep(20);
    expect(runtime.last.sent.map((m) => m.text)).toEqual(["espero turno"]);
    expect(await userTexts(second.id)).toEqual(["espero turno"]);
  });

  test("guardar una persona avisa a todos los clientes con la lista nueva (personas.changed)", async () => {
    const { client } = await start();
    const profile = (await client.request("persona.get", { personaId: "kai" })) as Record<string, unknown>;
    const changed = client.waitFor("personas.changed");
    await client.request("persona.save", { profile: { ...profile, id: "nova", name: "Nova" }, create: true });
    const list = (await changed) as { id: string }[];
    expect(list.map((p) => p.id)).toContain("nova");
  });

  test("con poca RAM no arranca", async () => {
    const { client, projectDir } = await start({ freeMemoryMb: 100 });
    expect(await rejectionOf(client.request("session.start", { personaId: "kai", projectDir }))).toMatchObject({ code: "capacity" });
  });

  test("detener y volver a escribir reanuda con el id del runtime", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir })) as { id: string };
    await client.request("session.stop", { sessionId: s.id });
    expect(runtime.last.stopped).toBe(true);
    await client.request("session.send", { sessionId: s.id, text: "¿sigues ahí?" });
    expect(runtime.sessions.length).toBe(2);
    expect(runtime.last.spec.resumeId).toBe("runtime-1");
  });

  test("errores de validación y de dominio vuelven como error con código", async () => {
    const { client, projectDir } = await start();
    expect(await rejectionOf(client.request("session.start", { personaId: "nadie", projectDir }))).toMatchObject({ code: "not_found" });
    expect(await rejectionOf(client.request("session.start", { personaId: "kai", projectDir: "/no/existe" }))).toMatchObject({ code: "invalid" });
    expect(await rejectionOf(client.request("session.send", { sessionId: "x" }))).toMatchObject({ code: "invalid_payload" });
  });
});

describe("permisos", () => {
  test("petición → app → aprobar con botón → el runtime recibe allow; estados intermedios", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "corre ls" })) as { id: string };
    const answer = runtime.last.ask("Bash", { command: "ls" });
    const req = await client.waitFor("permission.requested");
    expect(req).toMatchObject({ sessionId: s.id, personaId: "kai", toolName: "Bash", inputSummary: "Bash · ls", canRemember: true });
    await client.waitFor("session.status", (p) => p.state === "waiting_permission");
    await client.request("permission.respond", { requestId: req.requestId, decision: "allow" });
    expect(await answer).toEqual({ behavior: "allow", remember: undefined });
    await client.waitFor("permission.resolved", (p) => p.decision === "allow");
    expect(await rejectionOf(client.request("permission.respond", { requestId: req.requestId, decision: "allow" }))).toMatchObject({
      code: "not_pending",
    });
  });

  test("al reconectar, la app recibe el replay y los permisos pendientes", async () => {
    const { hub, client, runtime, projectDir } = await start();
    await client.request("session.start", { personaId: "kai", projectDir, text: "hola" });
    void runtime.last.ask("Write", { file_path: "/tmp/x" });
    await client.waitFor("permission.requested");

    const again = await HubClient.connect(hub.url);
    await again.request("hello", { token: TOKEN, lastSeq: 0 });
    const replayed = await again.waitFor("session.event", (e) => e.event.kind === "user_message");
    expect(replayed.seq).toBe(1);
    const pending = await again.waitFor("permission.requested");
    expect(pending.inputSummary).toBe("Write · /tmp/x");
    again.close();
  });

  test("detener la sesión hace caducar sus permisos", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, text: "x" })) as { id: string };
    const answer = runtime.last.ask("Bash", { command: "rm algo" });
    await client.waitFor("permission.requested");
    await client.request("session.stop", { sessionId: s.id });
    expect((await answer).behavior).toBe("deny");
    await client.waitFor("permission.resolved", (p) => p.decision === "expired");
  });
});

describe("cuota", () => {
  test("los eventos de cuota del runtime llegan a la app", async () => {
    const { client, runtime, projectDir } = await start();
    await client.request("session.start", { personaId: "kai", projectDir });
    runtime.last.cb.onQuota({ status: "allowed", fiveHour: { utilization: 0.75 }, updatedAt: 1 });
    expect((await client.waitFor("quota")).fiveHour?.utilization).toBe(0.75);
    expect((await client.waitFor("notice")).level).toBe("warning");
  });
});

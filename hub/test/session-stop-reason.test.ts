import { afterEach, describe, expect, test } from "bun:test";
import { sessionTools } from "../src/coordinator/tools/session-tools.ts";
import type { SessionSummary } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const start = async (opts?: Parameters<typeof startTestHub>[0]) => (current = await startTestHub(opts));

const session = (t: TestHub, input: Record<string, unknown> = {}) =>
  t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, ...input }) as Promise<Listed>;

type Listed = SessionSummary & { stopReason?: string | null; stoppedAt?: number | null };
const listed = async (t: TestHub, id: string) =>
  ((await t.client.request("sessions.list")) as Listed[]).find((s) => s.id === id);
const historyKinds = async (t: TestHub, id: string) =>
  ((await t.client.request("session.history", { sessionId: id })) as { event: { kind: string } }[]).map((h) => h.event.kind);

describe("parada de sesiones: motivo y aviso al coordinador", () => {
  test("fin normal guarda stopReason y stoppedAt", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as Listed;
    t.runtime.last.cb.onExit(undefined);
    const after = await listed(t, s.id);
    expect(after).toMatchObject({ state: "stopped", stopReason: "finished" });
    expect(after!.stoppedAt).toBeNumber();
  });

  test("error con 137 se guarda como killed y avisa al coordinador con el motivo", async () => {
    const t = await start();
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as Listed;
    const child = t.hub.sessions.start(
      { personaId: "kai", projectDir: t.projectDir, title: "Jamie J2" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    );
    const before = t.runtime.sessions[0]!.sent.length;
    t.runtime.sessions[1]!.cb.onExit("claude exited with code 137 (SIGKILL)");
    await Bun.sleep(10);
    const after = await listed(t, child.id);
    expect(after!.state).toBe("error");
    expect(after!.stopReason).toMatch(/^killed .*137/);
    const notice = t.runtime.sessions[0]!.sent.at(-1)!.text;
    expect(t.runtime.sessions[0]!.sent.length).toBe(before + 1);
    expect(notice).toContain("Jamie J2");
    expect(notice).toContain("stopped:");
    expect(notice).toContain("137");
  });

  test("el session_stop del propio coordinador no le devuelve un aviso", async () => {
    const t = await start();
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as Listed;
    const child = t.hub.sessions.start(
      { personaId: "kai", projectDir: t.projectDir, title: "hija" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    );
    const before = t.runtime.sessions[0]!.sent.length;
    t.hub.sessions.stop(child.id, { actor: { kind: "session", sessionId: coord.id, personaId: "kai" } });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(before);
    expect((await listed(t, child.id))!.stopReason).toBe("stopped by coordinator");
  });

  test("un steer que llega mientras corre y el proceso muere se reenvía al relanzar", async () => {
    const t = await start();
    const s = (await session(t, { text: "empieza" })) as Listed;
    const dying = t.runtime.last;
    await t.client.request("session.send", { sessionId: s.id, text: "mensaje tardío", mode: "steer" });
    // Actividad del turno que ya estaba en curso: no debe borrar el steer pendiente.
    dying.cb.onEvent({ kind: "text", messageId: "m1", text: "trabajando" });
    dying.cb.onExit("claude exited with code 137 (SIGKILL)");
    await Bun.sleep(10);
    const after = await listed(t, s.id);
    expect(after!.state).toBe("running");
    expect(t.runtime.sessions).toHaveLength(2);
    expect(t.runtime.sessions[1]!.sent.at(-1)!.text).toContain("mensaje tardío");
    // El mensaje ya estaba registrado: al reenviarlo no se duplica en el transcript.
    expect((await historyKinds(t, s.id)).filter((k) => k === "user_message")).toHaveLength(2);
  });

  test("un queue detrás del turno en curso sobrevive al turn_end de ese turno", async () => {
    const t = await start();
    const s = (await session(t, { text: "empieza" })) as Listed;
    const dying = t.runtime.last;
    await t.client.request("session.send", { sessionId: s.id, text: "en cola", mode: "queue" });
    dying.cb.onEvent({ kind: "turn_end", outcome: "success", numTurns: 1, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } });
    dying.cb.onExit("claude exited with code 137");
    await Bun.sleep(10);
    expect(t.runtime.sessions).toHaveLength(2);
    expect(t.runtime.sessions[1]!.sent.at(-1)!.text).toContain("en cola");
  });

  test("no se relanza en bucle: un segundo kill con el mensaje aún pendiente se para", async () => {
    const t = await start();
    const s = (await session(t, { text: "empieza" })) as Listed;
    await t.client.request("session.send", { sessionId: s.id, text: "pendiente", mode: "steer" });
    t.runtime.sessions[0]!.cb.onExit("exit code 137");
    t.runtime.sessions[1]!.cb.onExit("exit code 137");
    t.runtime.sessions[2]!.cb.onExit("exit code 137");
    await Bun.sleep(10);
    expect(t.runtime.sessions).toHaveLength(3);
    const after = await listed(t, s.id);
    expect(after!.state).toBe("error");
    expect(after!.stopReason).toContain("137");
  });

  test("al relanzar expira el permiso que dejó colgado el proceso muerto", async () => {
    const t = await start();
    const s = (await session(t, { text: "empieza" })) as Listed;
    const dying = t.runtime.last;
    await t.client.request("session.send", { sessionId: s.id, text: "pendiente", mode: "steer" });
    const answer = dying.ask("Bash", { command: "ls" });
    await t.client.waitFor("permission.requested");
    dying.cb.onExit("exit code 137");
    await Bun.sleep(10);
    expect(await t.client.request("permissions.list")).toEqual([]);
    expect((await answer).behavior).toBe("deny");
    expect((await listed(t, s.id))!.state).toBe("running");
  });

  test("una parada que hace el propio hub no se etiqueta como del usuario", async () => {
    const t = await start();
    const s = (await session(t)) as Listed;
    t.hub.sessions.stop(s.id);
    expect((await listed(t, s.id))!.stopReason).toBe("stopped by the hub");
  });

  test("sessions_list y session_status devuelven stopReason y la hora", async () => {
    const t = await start();
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as Listed;
    const child = t.hub.sessions.start(
      { personaId: "kai", projectDir: t.projectDir, title: "hija" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    );
    t.runtime.sessions[1]!.cb.onExit("boom");
    await Bun.sleep(10);

    const tools = sessionTools({
      dispatch: (() => Promise.reject(new Error("no usado"))) as never,
      queries: t.hub.queries,
      worktrees: {} as never,
      newId: () => "x",
    });
    const host = { sessionId: coord.id, personaId: "kai", projectDir: t.projectDir };
    const ctx = {} as never;
    const list = (await tools.find((x) => x.name === "sessions_list")!.run({}, host, ctx)) as Record<string, unknown>[];
    const row = list.find((r) => r.id === child.id)!;
    expect(row.state).toBe("error");
    expect(row.stopReason).toBe("error: boom");
    expect(row.stoppedAt).toBeNumber();

    const status = (await tools.find((x) => x.name === "session_status")!.run({ sessionId: child.id }, host, ctx)) as Record<string, unknown>;
    expect(status.stopReason).toBe("error: boom");
    expect(status.stoppedAt).toBeNumber();
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { openDatabase } from "../src/store/database.ts";
import { SessionRepository } from "../src/store/session-repository.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
const start = async (opts?: Parameters<typeof startTestHub>[0]) => (current = await startTestHub(opts));
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

type Summary = { id: string; model: string; effort: string | null; permissionMode: string };

describe("ajustes de sesión (modelo, esfuerzo, modo)", () => {
  test("una sesión nueva copia los de la persona, salvo los que se indiquen, y el runtime arranca con ellos", async () => {
    const { client, runtime, projectDir } = await start();
    const a = (await client.request("session.start", { personaId: "kai", projectDir })) as Summary;
    const persona = runtime.last.spec.persona;
    expect(a).toMatchObject({ model: persona.model, effort: persona.effort ?? null, permissionMode: persona.permissionMode });

    const b = (await client.request("session.start", { personaId: "kai", projectDir, model: "opus", effort: "high", permissionMode: "plan" })) as Summary;
    expect(b).toMatchObject({ model: "opus", effort: "high", permissionMode: "plan" });
    expect(runtime.last.spec.settings).toEqual({ model: "opus", effort: "high", permissionMode: "plan" });
  });

  test("con la sesión viva se aplican en el acto y quedan guardados; un campo sin indicar no cambia", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir, model: "sonnet", effort: "medium" })) as Summary;
    const r = (await client.request("session.configure", { sessionId: s.id, permissionMode: "auto" })) as Summary;
    expect(r).toMatchObject({ model: "sonnet", effort: "medium", permissionMode: "auto" });
    expect(runtime.last.configured).toEqual([{ model: "sonnet", effort: "medium", permissionMode: "auto" }]);

    // null vuelve al esfuerzo por defecto del modelo.
    await client.request("session.configure", { sessionId: s.id, model: "opus", effort: null });
    const listed = ((await client.request("sessions.list", {})) as Summary[]).find((x) => x.id === s.id)!;
    expect(listed).toMatchObject({ model: "opus", effort: null, permissionMode: "auto" });
  });

  test("con la sesión detenida se guardan y la sesión se reanuda con ellos", async () => {
    const { client, runtime, projectDir } = await start();
    const s = (await client.request("session.start", { personaId: "kai", projectDir })) as Summary;
    await client.request("session.stop", { sessionId: s.id });
    await client.request("session.configure", { sessionId: s.id, model: "haiku", permissionMode: "plan" });
    expect(runtime.last.configured).toEqual([]);
    await client.request("session.send", { sessionId: s.id, text: "sigue" });
    expect(runtime.sessions.length).toBe(2);
    expect(runtime.last.spec.settings).toMatchObject({ model: "haiku", permissionMode: "plan" });
  });

  test("un runtime que no cambia ajustes en vivo lo dice con un error claro y no guarda nada", async () => {
    const runtime = new FakeRuntime({ capabilities: { liveSettings: false } });
    // Sin configure(): como opencode.
    const startOriginal = runtime.start.bind(runtime);
    runtime.start = (spec, cb) => {
      const { configure: _, ...rest } = startOriginal(spec, cb);
      return rest;
    };
    const { client, projectDir } = await start({ runtime });
    const s = (await client.request("session.start", { personaId: "kai", projectDir, model: "sonnet" })) as Summary;
    expect(await rejectionOf(client.request("session.configure", { sessionId: s.id, model: "opus" }))).toMatchObject({ code: "invalid", message: expect.stringContaining("stop it") });
    expect(((await client.request("sessions.list", {})) as Summary[])[0]!.model).toBe("sonnet");
  });

  test("models.list da la lista de reserva hasta que el runtime informa de los modelos de la cuenta", async () => {
    const { client, runtime, projectDir } = await start();
    expect(((await client.request("models.list", {})) as { value: string }[]).map((m) => m.value)).toEqual(["opus", "sonnet", "haiku"]);
    await client.request("session.start", { personaId: "kai", projectDir });
    runtime.last.cb.onModels?.([{ value: "claude-opus-5-5", displayName: "Opus 5.5", efforts: ["low", "high", "max"] }]);
    expect(await client.request("models.list", {})).toEqual([{ value: "claude-opus-5-5", displayName: "Opus 5.5", efforts: ["low", "high", "max"] }]);
  });

  test("las sesiones de antes de la migración heredan los ajustes de su persona", () => {
    const db = openDatabase(":memory:");
    db.run("INSERT INTO sessions (id, persona_id, project_dir, title, state, created_at, updated_at) VALUES ('viejo', 'kai', '/p', 't', 'stopped', 1, 1)");
    const repo = new SessionRepository(db);
    expect(repo.backfillSettings(() => ({ model: "sonnet", effort: "high", permissionMode: "default" }))).toBe(1);
    expect(repo.get("viejo")).toMatchObject({ model: "sonnet", effort: "high", permissionMode: "default" });
    expect(repo.backfillSettings(() => ({ model: "x", effort: null, permissionMode: "plan" }))).toBe(0);
  });
});

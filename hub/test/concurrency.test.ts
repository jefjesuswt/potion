import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SdkEventMapper } from "../src/runtime/claude/sdk-event-mapper.ts";
import { nextState } from "../src/sessions/session-state.ts";
import { PermissionBroker } from "../src/permissions/permission-broker.ts";
import { PermissionRepository } from "../src/store/permission-repository.ts";
import { openDatabase } from "../src/store/database.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { AgentRuntime } from "../src/runtime/agent-runtime.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

// Regresiones de la auditoría de arquitectura (bloque A).

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
const start = async (opts?: Parameters<typeof startTestHub>[0]) => (current = await startTestHub(opts));
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});
const stateOf = (t: TestHub, id: string) => t.hub.queries.list().find((s) => s.id === id)?.state;

describe("apagado", () => {
  test("stopAll no arranca las sesiones de la cola: las deja detenidas", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const live = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "trabaja" })) as { id: string };
    const queued = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    t.hub.sessions.stopAll();
    expect(t.runtime.sessions.length).toBe(1);
    expect(stateOf(t, live.id)).toBe("stopped");
    expect(stateOf(t, queued.id)).toBe("stopped");
  });

  test("mientras el hub se apaga no se admiten sesiones nuevas", async () => {
    const t = await start();
    t.hub.sessions.stopAll();
    expect(await rejectionOf(t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir }))).toMatchObject({ code: "capacity" });
    expect(t.runtime.sessions.length).toBe(0);
  });
});

describe("interrupt sin turno en curso", () => {
  test("en una sesión idle no llama al runtime, y el turno siguiente no sale marcado como interrumpido", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    await t.client.request("session.interrupt", { sessionId: s.id });
    expect(t.runtime.last.interrupted).toBe(0);
    await t.client.request("session.send", { sessionId: s.id, text: "hola" });
    t.runtime.last.reply("hola");
    const end = await t.client.waitFor("session.event", (e) => e.event.kind === "turn_end");
    expect(end.event).toMatchObject({ outcome: "success" });
  });

  test("mapper: markInterrupted sin turno activo no contamina el siguiente result", () => {
    const m = new SdkEventMapper();
    const result = { type: "result", subtype: "success", num_turns: 1, total_cost_usd: 0, usage: {} } as never;
    m.markInterrupted(); // idle: no hay turno
    m.map({ type: "assistant", message: { id: "a", content: [] } } as never);
    expect((m.map(result)[0] as any).event.outcome).toBe("success");

    m.map({ type: "assistant", message: { id: "b", content: [] } } as never);
    m.markInterrupted(); // ahora sí hay turno
    expect((m.map({ ...(result as object), subtype: "error_during_execution" } as never)[0] as any).event.outcome).toBe("interrupted");
    m.markInterrupted(); // justo después del result: ya no hay turno
    m.map({ type: "assistant", message: { id: "c", content: [] } } as never);
    expect((m.map(result)[0] as any).event.outcome).toBe("success");
  });
});

describe("permisos", () => {
  test("una señal ya abortada caduca la petición al momento y no la anuncia", async () => {
    const bus = createHubBus();
    const requested: string[] = [];
    bus.on("permission.requested", (r) => requested.push(r.requestId));
    const broker = new PermissionBroker(new PermissionRepository(openDatabase(":memory:")), bus);
    const ctrl = new AbortController();
    ctrl.abort();
    const answer = await broker.request("s1", "kai", { requestId: "r1", toolName: "Bash", input: {}, canRemember: false }, ctrl.signal);
    expect(answer.behavior).toBe("deny");
    expect(broker.list()).toEqual([]);
    expect(requested).toEqual([]);
  });

  test("con dos permisos a la vez, la sesión sigue esperando hasta que se responden los dos", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "x" })) as { id: string };
    const a = t.runtime.last.ask("Bash", { command: "a" }, "ra");
    const b = t.runtime.last.ask("Bash", { command: "b" }, "rb");
    await t.client.request("permission.respond", { requestId: "ra", decision: "allow" });
    await a;
    expect(stateOf(t, s.id)).toBe("waiting_permission");
    await t.client.request("permission.respond", { requestId: "rb", decision: "allow" });
    await b;
    expect(stateOf(t, s.id)).toBe("running");
  });
});

describe("orden de estado y eventos", () => {
  test("quien recibe el turn_end ya ve la sesión en idle", async () => {
    const t = await start();
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "x" })) as { id: string };
    let stateSeen: string | undefined;
    t.hub.bus.on("session.event", (e) => {
      if (e.event.kind === "turn_end") stateSeen = stateOf(t, s.id);
    });
    t.runtime.last.reply("listo");
    expect(stateSeen).toBe("idle");
  });
});

describe("reanudar", () => {
  test("si el runtime falla al reanudar, la sesión queda en error con su motivo (no colgada en starting)", async () => {
    const fake = new FakeRuntime();
    let calls = 0;
    const flaky: AgentRuntime = {
      capabilities: fake.capabilities,
      start: (spec, cb) => {
        if (++calls === 2) throw new Error("claude no arranca");
        return fake.start(spec, cb);
      },
    };
    const t = await start({ runtime: flaky as FakeRuntime });
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    await t.client.request("session.stop", { sessionId: s.id });
    expect(await rejectionOf(t.client.request("session.send", { sessionId: s.id, text: "¿sigues?" }))).toMatchObject({ code: "not_live" });
    expect(stateOf(t, s.id)).toBe("error");
    const history = (await t.client.request("session.history", { sessionId: s.id })) as { event: { kind: string; message?: string } }[];
    expect(history.at(-1)!.event).toMatchObject({ kind: "runtime_error", message: "No pude reanudar la sesión: claude no arranca" });
  });
});

describe("máquina de estados", () => {
  test("ready y resumed son transiciones explícitas", () => {
    expect(nextState("starting", "ready")).toBe("idle");
    expect(nextState("stopped", "resumed")).toBe("starting");
    expect(nextState("error", "resumed")).toBe("starting");
    expect(nextState("idle", "resumed")).toBe("idle");
  });
});

describe("pausar sesiones en reposo para dejar hueco", () => {
  const startKai = (t: TestHub, text?: string) =>
    t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text }) as Promise<{ id: string; state: string }>;

  test("sin hueco, una sesión nueva pausa la idle más antigua y arranca; escribirle la reanuda", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const idle = await startKai(t);
    const fresh = await startKai(t, "hola");
    expect(fresh.state).not.toBe("queued");
    expect(stateOf(t, idle.id)).toBe("stopped");
    expect((await t.client.waitFor("notice")).message).toContain("paused to free a slot");

    // La nueva sigue con su turno: la pausada no puede volver (no hay idle que pausar).
    expect(await rejectionOf(t.client.request("session.send", { sessionId: idle.id, text: "x" }))).toMatchObject({ code: "capacity" });
    t.runtime.last.reply("listo");
    await t.client.waitFor("session.status", (p) => p.sessionId === fresh.id && p.state === "idle");
    // Ahora la nueva está idle: escribir a la pausada la reanuda y pausa la otra.
    await t.client.request("session.send", { sessionId: idle.id, text: "sigue" });
    expect(stateOf(t, idle.id)).not.toBe("stopped");
    expect(stateOf(t, fresh.id)).toBe("stopped");
  });

  test("una sesión en cola arranca cuando la que ocupa el hueco termina su turno", async () => {
    const t = await start({ maxConcurrentSessions: 1 });
    const busy = await startKai(t, "trabaja");
    const queued = await startKai(t, "cuando puedas");
    expect(queued.state).toBe("queued");
    t.runtime.last.reply("listo");
    await t.client.waitFor("session.status", (p) => p.sessionId === queued.id && p.state === "running");
    expect(stateOf(t, busy.id)).toBe("stopped");
    expect(t.runtime.last.sent).toEqual([{ text: "cuando puedas", mode: "steer" }]);
  });
});

describe("límites de concurrencia por runtime (claude, opencode, agy)", () => {
  const addPersona = (dir: string, id: string, runtime: string, model: string) => {
    mkdirSync(join(dir, id), { recursive: true });
    writeFileSync(join(dir, id, "persona.yaml"), `id: ${id}\nname: ${id}\nrole: worker\nruntime: ${runtime}\nmodel: ${model}\n`);
  };

  test("cada runtime tiene su propio límite: llenar claude no bloquea opencode ni agy, y llenar opencode no pausa claude", async () => {
    const opencode = new FakeRuntime({ capabilities: { steer: false, hubTools: false } });
    const agy = new FakeRuntime({ capabilities: { steer: false, hubTools: false } });
    const t = await start({
      maxConcurrentSessions: 1,
      runtimeLimits: { claude: 1, opencode: 1, agy: 1 },
      extraRuntimes: { opencode, agy },
    });
    addPersona(t.personasDir, "oc", "opencode", "opencode/big-pickle");
    addPersona(t.personasDir, "gem", "agy", "gemini-4-neon-high");

    // Claude en reposo ocupa su hueco (1/1).
    const c1 = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string; state: string };
    expect(c1.state).toBe("idle");

    // OpenCode y agy arrancan sin tocar a Claude.
    const o1 = (await t.client.request("session.start", { personaId: "oc", projectDir: t.projectDir, text: "o1" })) as { id: string; state: string };
    const a1 = (await t.client.request("session.start", { personaId: "gem", projectDir: t.projectDir, text: "a1" })) as { id: string; state: string };
    expect(o1.state).toBe("running");
    expect(a1.state).toBe("running");
    expect(stateOf(t, c1.id)).toBe("idle");

    // Un segundo opencode se encola (opencode 1/1 trabajando) y NO pausa a Claude idle.
    const o2 = (await t.client.request("session.start", { personaId: "oc", projectDir: t.projectDir, text: "o2" })) as { id: string; state: string };
    expect(o2.state).toBe("queued");
    expect(stateOf(t, c1.id)).toBe("idle");

    // Un segundo agy también se encola por su propio límite (1/1).
    const a2 = (await t.client.request("session.start", { personaId: "gem", projectDir: t.projectDir, text: "a2" })) as { id: string; state: string };
    expect(a2.state).toBe("queued");

    // Si termina agy antes que opencode, a2 sale de la cola aunque o2 entrara antes.
    agy.last.reply("listo agy");
    await t.client.waitFor("session.status", (p) => p.sessionId === a2.id && p.state === "running");
    expect(stateOf(t, o2.id)).toBe("queued");
    expect(stateOf(t, c1.id)).toBe("idle");
  });
});

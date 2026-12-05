import { describe, expect, test } from "bun:test";
import { InputQueue } from "../src/shared/input-queue.ts";
import { summarizeToolInput } from "../src/shared/tool-summary.ts";
import { nextState } from "../src/sessions/session-state.ts";
import { CapacityGuard } from "../src/sessions/capacity-guard.ts";
import { SdkEventMapper } from "../src/runtime/claude/sdk-event-mapper.ts";
import { clipOutput } from "../src/shared/tool-summary.ts";
import { PersonaRepository } from "../src/personas/persona-repository.ts";
import { composePersonaPrompt } from "../src/personas/prompt-composer.ts";
import { openDatabase } from "../src/store/database.ts";
import { EventRepository } from "../src/store/event-repository.ts";
import { PermissionRepository } from "../src/store/permission-repository.ts";
import { PermissionBroker } from "../src/permissions/permission-broker.ts";
import { QuotaMeter } from "../src/quota/quota-meter.ts";
import { createHubBus } from "../src/hub-events.ts";
import { tempHome } from "./fakes/fixtures.ts";

describe("InputQueue", () => {
  test("entrega en orden lo empujado antes y después de empezar a iterar, y termina al cerrar", async () => {
    const q = new InputQueue<number>();
    q.push(1);
    const out: number[] = [];
    const done = (async () => {
      for await (const n of q) out.push(n);
    })();
    q.push(2);
    await Bun.sleep(1);
    q.push(3);
    q.close();
    await done;
    expect(out).toEqual([1, 2, 3]);
  });
});

describe("summarizeToolInput", () => {
  test("prefiere el comando o la ruta, y trunca", () => {
    expect(summarizeToolInput("Bash", { command: "ls -la" })).toBe("Bash · ls -la");
    expect(summarizeToolInput("Write", { file_path: "/a/b.txt", content: "x" })).toBe("Write · /a/b.txt");
    expect(summarizeToolInput("Bash", { command: "x".repeat(500) }).length).toBe(160);
  });
});

describe("nextState", () => {
  test("ciclo normal y señales ignoradas", () => {
    expect(nextState("idle", "message_sent")).toBe("running");
    expect(nextState("running", "permission_wait")).toBe("waiting_permission");
    expect(nextState("waiting_permission", "permission_done")).toBe("running");
    expect(nextState("running", "turn_end")).toBe("idle");
    expect(nextState("idle", "permission_done")).toBe("idle");
    expect(nextState("stopped", "message_sent")).toBe("stopped");
  });
});

describe("CapacityGuard", () => {
  test("bloquea por concurrencia y por RAM", () => {
    expect(new CapacityGuard(2, 1000, () => 5000).check(1).ok).toBe(true);
    expect(new CapacityGuard(2, 1000, () => 5000).check(2).ok).toBe(false);
    expect(new CapacityGuard(2, 1000, () => 500).check(0).ok).toBe(false);
    expect(new CapacityGuard(2, 1000, () => null).check(0).ok).toBe(true);
  });
});

describe("SdkEventMapper", () => {
  const mapper = () => new SdkEventMapper(() => 42);

  test("init → id de sesión del runtime y sus MCP", () => {
    expect(mapper().map({ type: "system", subtype: "init", session_id: "abc" } as never)).toEqual([
      { type: "runtime_session_id", id: "abc" },
      { type: "connectors", connectors: [] },
    ]);
    const servers = [{ name: "potion", status: "connected", source: "sdk" }, { name: "github", status: "failed" }];
    expect(mapper().map({ type: "system", subtype: "init", session_id: "abc", mcp_servers: servers } as never)[1]).toEqual({
      type: "connectors",
      connectors: [{ name: "potion", status: "connected", source: "sdk" }, { name: "github", status: "failed" }],
    });
  });

  test("deltas de texto usan el id del mensaje en streaming", () => {
    const m = mapper();
    m.map({ type: "stream_event", event: { type: "message_start", message: { id: "msg1" } } } as never);
    expect(
      m.map({ type: "stream_event", event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ho" } } } as never),
    ).toEqual([{ type: "event", event: { kind: "text_delta", messageId: "msg1:0", delta: "ho" } }]);
  });

  test("assistant → text y tool_use con el mismo id que los deltas", () => {
    const items = mapper().map({
      type: "assistant",
      message: {
        id: "msg1",
        content: [
          { type: "text", text: "hola" },
          { type: "tool_use", id: "t1", name: "Bash", input: { command: "ls" } },
        ],
      },
    } as never);
    expect(items).toEqual([
      { type: "event", event: { kind: "text", messageId: "msg1:0", text: "hola" } },
      { type: "event", event: { kind: "tool_use", toolUseId: "t1", name: "Bash", summary: "Bash · ls", input: { command: "ls" } } },
    ]);
  });

  test("tool_result y result (normal e interrumpido)", () => {
    const m = mapper();
    expect(
      m.map({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t1", content: "uno" }] } } as never),
    ).toEqual([{ type: "event", event: { kind: "tool_result", toolUseId: "t1", isError: false, summary: "uno", output: "uno" } }]);
    const result = { type: "result", subtype: "error_during_execution", num_turns: 2, total_cost_usd: 0.01, usage: { input_tokens: 3, output_tokens: 4 } };
    m.markInterrupted();
    expect((m.map(result as never)[0] as any).event.outcome).toBe("interrupted");
    expect((m.map(result as never)[0] as any).event.outcome).toBe("error");
  });

  test("interrumpir justo después de enviar, antes de que el SDK emita nada, cierra el turno como interrumpido", () => {
    const m = mapper();
    m.markTurnStarted(); // el hub acaba de enviar el mensaje
    m.markInterrupted();
    const result = { type: "result", subtype: "error_during_execution", num_turns: 0, total_cost_usd: 0, usage: {} };
    expect((m.map(result as never)[0] as any).event.outcome).toBe("interrupted");
    // Sin turno en curso, interrumpir no marca el siguiente.
    m.markInterrupted();
    expect((m.map({ ...result, subtype: "success" } as never)[0] as any).event.outcome).toBe("success");
  });

  test("la salida de una herramienta conserva sus líneas; si es enorme, quedan el principio y el final", () => {
    const [item] = mapper().map({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "t", content: "README.md\npotion.txt\n" }] } } as never);
    expect((item as any).event).toMatchObject({ summary: "README.md potion.txt", output: "README.md\npotion.txt" });
    const long = "INICIO" + "x".repeat(10_000) + "FINAL";
    const clipped = clipOutput(long, 100);
    expect(clipped.startsWith("INICIO")).toBe(true);
    expect(clipped.endsWith("FINAL")).toBe(true);
    expect(clipped).toContain("characters omitted");
  });

  test("rate_limit_event → cuota con ventanas de 5 h y 7 días", () => {
    const [item] = mapper().map({
      type: "rate_limit_event",
      rate_limit_info: {
        status: "allowed",
        unifiedWindows: { five_hour: { utilization: 0.16, resetsAt: 1 }, seven_day: { utilization: 0.02, resetsAt: 2 } },
      },
    } as never);
    expect(item).toEqual({
      type: "quota",
      quota: { status: "allowed", fiveHour: { utilization: 0.16, resetsAt: 1 }, sevenDay: { utilization: 0.02, resetsAt: 2 }, updatedAt: 42 },
    });
  });
});

describe("Personas", () => {
  test("carga la persona de ejemplo y compone el prompt con soul e índice de memoria", () => {
    const { personasDir } = tempHome();
    const repo = new PersonaRepository(personasDir);
    expect(repo.list().map((p) => p.id)).toEqual(["kai", "rex"]);
    const kai = repo.get("kai")!;
    expect(kai.model).toBe("sonnet");
    const prompt = composePersonaPrompt(kai);
    expect(prompt).toContain("Eres Kai");
    expect(prompt).toContain("reutilizar");
    expect(prompt).toContain(kai.memoryDir);
  });

  test("rechaza ids raros (sin path traversal)", () => {
    const { personasDir } = tempHome();
    expect(new PersonaRepository(personasDir).get("../etc")).toBeNull();
  });
});

describe("EventRepository", () => {
  test("seq global y consultas por sesión", () => {
    const repo = new EventRepository(openDatabase(":memory:"));
    const a = repo.append("s1", 1, { kind: "runtime_error", message: "a" });
    const b = repo.append("s2", 2, { kind: "runtime_error", message: "b" });
    expect(b).toBe(a + 1);
    expect(repo.lastSeq()).toBe(b);
    expect(repo.after(a).map((e) => e.sessionId)).toEqual(["s2"]);
    expect(repo.forSession("s1").length).toBe(1);
  });
});

describe("PermissionBroker", () => {
  const setup = () => {
    const bus = createHubBus();
    const emitted: string[] = [];
    bus.on("permission.requested", () => emitted.push("requested"));
    bus.on("permission.resolved", (p) => emitted.push(`resolved:${p.decision}`));
    const broker = new PermissionBroker(new PermissionRepository(openDatabase(":memory:")), bus, () => 1);
    return { broker, emitted };
  };
  const ask = (requestId: string) => ({ requestId, toolName: "Bash", input: { command: "ls" }, canRemember: true });

  test("allow con remember; una segunda respuesta se rechaza", async () => {
    const { broker, emitted } = setup();
    const answer = broker.request("s1", "kai", ask("r1"), new AbortController().signal);
    expect(broker.list()[0]!.inputSummary).toBe("Bash · ls");
    expect(broker.respond({ requestId: "r1", decision: "allow", remember: true })).toBe(true);
    expect(await answer).toEqual({ behavior: "allow", remember: true });
    expect(broker.respond({ requestId: "r1", decision: "deny" })).toBe(false);
    expect(emitted).toEqual(["requested", "resolved:allow"]);
  });

  test("deny con mensaje por defecto; abort y stop hacen caducar", async () => {
    const { broker, emitted } = setup();
    const denied = broker.request("s1", "kai", ask("r1"), new AbortController().signal);
    broker.respond({ requestId: "r1", decision: "deny" });
    expect((await denied).behavior).toBe("deny");

    const ctrl = new AbortController();
    const aborted = broker.request("s1", "kai", ask("r2"), ctrl.signal);
    ctrl.abort();
    expect(await aborted).toEqual({ behavior: "deny", message: "The permission request expired." });

    const stopped = broker.request("s2", "kai", ask("r3"), new AbortController().signal);
    broker.expireForSession("s2");
    expect((await stopped).behavior).toBe("deny");
    expect(emitted.filter((e) => e === "resolved:expired").length).toBe(2);
  });
});

describe("QuotaMeter", () => {
  test("avisa solo al cruzar el 70 % hacia arriba", () => {
    const bus = createHubBus();
    const notices: string[] = [];
    bus.on("notice", (n) => notices.push(n.message));
    const meter = new QuotaMeter(bus);
    const q = (u: number) => ({ status: "allowed", fiveHour: { utilization: u }, updatedAt: 0 });
    meter.update(q(0.5));
    meter.update(q(0.72));
    meter.update(q(0.8));
    expect(notices).toEqual(["5-hour quota at 72%."]);
    expect(meter.current()?.fiveHour?.utilization).toBe(0.8);
  });
});

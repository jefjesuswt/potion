import { afterEach, describe, expect, test } from "bun:test";
import { CrewEventMapper } from "../src/runtime/claude/crew-event-mapper.ts";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { FakeSession } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("CrewEventMapper (mensajes del Agent SDK)", () => {
  test("solo cuenta las tareas local_agent, con su avance y su final", () => {
    const m = new CrewEventMapper();
    const sys = (x: Record<string, unknown>) => m.map({ type: "system", ...x } as never);
    expect(sys({ subtype: "task_started", task_id: "b1", task_type: "local_bash", description: "ls" })).toEqual([]);
    expect(sys({ subtype: "task_started", task_id: "t1", task_type: "local_agent", tool_use_id: "A1", subagent_type: "general-purpose", description: "Write tests" }))
      .toEqual([{ kind: "agent_started", taskId: "t1", toolUseId: "A1", type: "general-purpose", description: "Write tests", depth: 1 }]);
    expect(sys({ subtype: "task_progress", task_id: "t1", description: "x", usage: { total_tokens: 900, tool_uses: 3, duration_ms: 4000 }, last_tool_name: "Edit" }))
      .toEqual([{ kind: "agent_progress", taskId: "t1", tokens: 900, toolUses: 3, durationMs: 4000, lastTool: "Edit", summary: undefined }]);
    expect(sys({ subtype: "task_progress", task_id: "b1", description: "x", usage: { total_tokens: 1, tool_uses: 0, duration_ms: 1 } })).toEqual([]);
    expect(sys({ subtype: "task_notification", task_id: "t1", status: "completed", summary: "Listo", output_file: "", usage: { total_tokens: 1200, tool_uses: 5, duration_ms: 9000 } }))
      .toEqual([{ kind: "agent_ended", taskId: "t1", status: "done", summary: "Listo", tokens: 1200, toolUses: 5, durationMs: 9000 }]);
    expect(sys({ subtype: "task_updated", task_id: "t1", patch: { status: "killed" } })).toEqual([{ kind: "agent_ended", taskId: "t1", status: "stopped" }]);
  });

  test("cada mensaje del modelo dice quién habla, su modelo, su contexto y qué herramientas pidió", () => {
    const frame = new CrewEventMapper().map({
      type: "assistant",
      parent_tool_use_id: "A1",
      message: {
        model: "claude-sonnet-5-5",
        usage: { input_tokens: 10, cache_read_input_tokens: 60000, cache_creation_input_tokens: 2000 },
        content: [{ type: "text", text: "hi" }, { type: "tool_use", id: "S1", name: "mcp__potion__step", input: {} }],
      },
    } as never);
    expect(frame).toEqual([{ kind: "frame", parentToolUseId: "A1", model: "claude-sonnet-5-5", contextTokens: 62010, toolUseIds: ["S1"] }]);
  });
});

function tool(s: FakeSession, name: string): HubTool {
  const t = s.spec.hubTools?.find((h) => h.name === name);
  if (!t) throw new Error(`sin herramienta ${name}`);
  return t;
}

describe("plan y subagentes de la sesión (session.crew)", () => {
  test("subagentes en vivo, pasos atribuidos por su tool_use y plan solo del agente principal", async () => {
    current = await startTestHub();
    const s = (await current.client.request("session.start", { personaId: "kai" })) as { id: string };
    expect(await current.client.request("session.crew", { sessionId: s.id })).toEqual({ sessionId: s.id, plan: null, agents: [] });
    const rt = current.runtime.last;

    // Un subagente arranca y su primer mensaje dice su modelo y su contexto.
    const started = current.client.waitFor("session.crew");
    rt.cb.onCrew?.({ kind: "agent_started", taskId: "t1", toolUseId: "A1", type: "general-purpose", description: "Write tests", depth: 1 });
    expect(((await started) as { agents: unknown[] }).agents).toHaveLength(1);
    rt.cb.onCrew?.({ kind: "frame", parentToolUseId: "A1", model: "claude-sonnet-5-5", contextTokens: 68000, toolUseIds: ["S1"] });
    rt.cb.onCrew?.({ kind: "frame", parentToolUseId: null, toolUseIds: ["P1", "P2"] });

    // `step` desde el subagente (S1) cuenta; desde el agente principal (P2) se ignora.
    expect((await tool(rt, "step").run({ done: 2, total: 5, note: "Light/dark toggle" }, { toolUseId: "S1" })).text).toContain("ok");
    expect((await tool(rt, "step").run({ done: 1, total: 2 }, { toolUseId: "P2" })).text).toContain("only subagents");

    // `progress` del agente principal (P1) vale; desde el subagente se ignora.
    rt.cb.onCrew?.({ kind: "frame", parentToolUseId: "A1", toolUseIds: ["S2"] });
    expect((await tool(rt, "progress").run({ title: "Hack", phase: "plan" }, { toolUseId: "S2" })).text).toContain("only the main agent");
    const tasks = [{ title: "Map" }, { title: "Tokens", after: [1] }, { title: "Toggle" }, { title: "Tests" }, { title: "Review" }];
    expect((await tool(rt, "progress").run({ title: "Dark mode", phase: "delegate", tasks, done: 2 }, { toolUseId: "P1" })).text).toBe(JSON.stringify("ok: 2/5 (delegate)"));

    rt.cb.onCrew?.({ kind: "agent_progress", taskId: "t1", tokens: 900, toolUses: 3, durationMs: 4000, lastTool: "Edit" });
    const crew = (await current.client.request("session.crew", { sessionId: s.id })) as {
      plan: { title: string; total: number; done: number; tasks: { title: string; after: number[] }[] };
      agents: Record<string, unknown>[];
    };
    expect(crew.plan).toMatchObject({ title: "Dark mode", total: 5, done: 2 });
    expect(crew.plan.tasks[1]).toEqual({ title: "Tokens", after: [1] });
    expect(crew.agents[0]).toMatchObject({
      id: "t1", status: "running", model: "claude-sonnet-5-5", contextTokens: 68000, tokens: 900, toolUses: 3,
      stepDone: 2, stepTotal: 5, stepNote: "Light/dark toggle", lastTool: "Edit",
    });

    // Al terminar: estado, resumen y hora de fin. Un `progress` después solo cambia lo que pasa.
    rt.cb.onCrew?.({ kind: "agent_ended", taskId: "t1", status: "done", summary: "Done", tokens: 1200 });
    await tool(rt, "progress").run({ done: 5, finished: true }, { toolUseId: "P2" });
    const end = (await current.client.request("session.crew", { sessionId: s.id })) as { plan: Record<string, unknown>; agents: Record<string, unknown>[] };
    expect(end.agents[0]).toMatchObject({ status: "done", summary: "Done", tokens: 1200 });
    expect(end.agents[0].endedAt).toBeNumber();
    expect(end.plan).toMatchObject({ title: "Dark mode", phase: "delegate", done: 5, total: 5, finished: true });
  });

  test("un `step` sin autor conocido va al único subagente en marcha", async () => {
    current = await startTestHub();
    const s = (await current.client.request("session.start", { personaId: "kai" })) as { id: string };
    const rt = current.runtime.last;
    rt.cb.onCrew?.({ kind: "agent_started", taskId: "t1", toolUseId: "A1", type: "general-purpose", description: "x", depth: 1 });
    expect((await tool(rt, "step").run({ done: 1, total: 3 })).text).toBe(JSON.stringify("ok"));
    const crew = (await current.client.request("session.crew", { sessionId: s.id })) as { agents: Record<string, unknown>[] };
    expect(crew.agents[0]).toMatchObject({ stepDone: 1, stepTotal: 3 });
  });
});

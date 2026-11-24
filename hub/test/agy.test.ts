import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { AgyEventMapper, type AgyLine } from "../src/runtime/agy/agy-event-mapper.ts";
import { agySettingsArgs, parseAgyModels } from "../src/runtime/agy/agy-info.ts";
import { AgyRuntime, type SpawnAgy } from "../src/runtime/agy/agy-runtime.ts";
import type { RuntimeStartSpec } from "../src/runtime/agent-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";

const FIXTURES = join(import.meta.dir, "fixtures");
const MODELS_OUT = readFileSync(join(FIXTURES, "agy-models.txt"), "utf8");
const STREAM_LINES = readFileSync(join(FIXTURES, "agy-stream.jsonl"), "utf8").trim().split("\n");

describe("agy-info: modelos y flags", () => {
  test("parseAgyModels lee también la salida sin terminal (id y nombre separados por un tabulador)", () => {
    const out = "Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\nclaude-opus-5-5\tClaude Opus 5.5\n";
    expect(parseAgyModels(out).map((m) => [m.value, m.displayName])).toEqual([
      ["gemini-4-neon-high", "Gemini 4 Neon (High)"],
      ["claude-opus-5-5", "Claude Opus 5.5"],
    ]);
  });

  test("parseAgyModels limpia el spinner, pone Gemini primero y solo ofrece esfuerzos cuando el id no los fija", () => {
    const models = parseAgyModels(MODELS_OUT);
    expect(models.map((m) => m.value)).toEqual([
      "gemini-4-neon-high",
      "gemini-4-neon-xhigh",
      "gemini-4-neon-medium",
      "gemini-4-neon-low",
      "gemini-pro-orchestrator",
      "gemini-3.8-flash-low",
      "claude-opus-5-5-high",
      "gpt-oss-120b-medium",
    ]);
    expect(models[0]).toEqual({ value: "gemini-4-neon-high", displayName: "Gemini 4 Neon (High)", efforts: [] });
    expect(models.find((m) => m.value === "gemini-pro-orchestrator")!.efforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
  });

  test("agySettingsArgs traduce modelo, esfuerzo (si no viene en el id) y modo", () => {
    expect(agySettingsArgs({ model: "gemini-4-neon-high", effort: "high", permissionMode: "default" })).toEqual([
      "--model",
      "gemini-4-neon-high",
    ]);
    expect(agySettingsArgs({ model: "gemini-pro-orchestrator", effort: "high", permissionMode: "auto" })).toEqual([
      "--model",
      "gemini-pro-orchestrator",
      "--effort",
      "high",
      "--mode",
      "auto",
    ]);
    expect(agySettingsArgs({ model: "gemini-3.8-flash-low", effort: null, permissionMode: "acceptEdits" })).toEqual([
      "--model",
      "gemini-3.8-flash-low",
      "--mode",
      "accept-edits",
    ]);
    expect(agySettingsArgs({ model: "gemini-3.8-flash-low", effort: null, permissionMode: "plan" })).toEqual([
      "--model",
      "gemini-3.8-flash-low",
      "--mode",
      "plan",
    ]);
    expect(agySettingsArgs({ model: "gemini-3.8-flash-low", effort: null, permissionMode: "dontAsk" })).toEqual([
      "--model",
      "gemini-3.8-flash-low",
      "--dangerously-skip-permissions",
    ]);
  });
});

describe("AgyEventMapper", () => {
  test("traduce stream-json real a runtime_session_id, text_delta, text y turn_end con uso", () => {
    const mapper = new AgyEventMapper();
    const mapped = STREAM_LINES.flatMap((l) => mapper.map(JSON.parse(l) as AgyLine));
    expect(mapped).toEqual([
      { type: "runtime_session_id", id: "conv-agy-1" },
      { type: "event", event: { kind: "text_delta", messageId: "agy-2", delta: "Hola " } },
      { type: "event", event: { kind: "text_delta", messageId: "agy-2", delta: "mundo\n" } },
      { type: "event", event: { kind: "text", messageId: "agy-2", text: "Hola mundo" } },
      {
        type: "event",
        event: {
          kind: "turn_end",
          outcome: "success",
          numTurns: 1,
          costUsd: 0,
          usage: { inputTokens: 1500, outputTokens: 4, cacheReadTokens: 200, cacheCreationTokens: 0 },
        },
      },
    ]);
  });

  test("un resultado con error emite runtime_error y cierra el turno como error", () => {
    const mapper = new AgyEventMapper("conv-1");
    const mapped = mapper.map({ event: "result", result: { status: "FAILED", error: "quota exceeded" } });
    expect(mapped[0]).toEqual({ type: "event", event: { kind: "runtime_error", message: "agy: quota exceeded" } });
    expect(mapped[1]).toMatchObject({ type: "event", event: { kind: "turn_end", outcome: "error" } });
  });
});

describe("AgyRuntime", () => {
  test("mantiene conversación con --conversation y aplica configure() en el turno siguiente", async () => {
    const calls: { args: string[]; cwd: string }[] = [];
    const spawn: SpawnAgy = (args, cwd) => {
      calls.push({ args, cwd });
      return {
        lines: (async function* () {
          for (const l of STREAM_LINES) yield l;
        })(),
        exited: Promise.resolve(0),
        stderr: Promise.resolve(""),
        kill: () => {},
      };
    };
    const rt = new AgyRuntime({ executable: "agy", spawn, cli: async () => MODELS_OUT });
    const ids: string[] = [];
    const events: unknown[] = [];
    const spec: RuntimeStartSpec = {
      persona: {
        id: "gem", name: "Gem", role: "worker", runtime: "agy", model: "gemini-3.8-flash-low",
        permissionMode: "default", tools: { allow: [], deny: [] }, maxTurns: 20, dir: "", memoryDir: "", soul: "", memoryIndex: "",
      },
      projectDir: "/tmp/p",
      settings: { model: "gemini-3.8-flash-low", effort: null, permissionMode: "default" },
      systemPromptAppend: "Eres Gem.",
    };
    const session = rt.start(spec, {
      onEvent: (e) => events.push(e),
      onRuntimeSessionId: (id) => ids.push(id),
      onQuota: () => {},
      onExit: () => {},
      askPermission: async () => ({ behavior: "deny", message: "no" }),
    });

    session.send("hola", "steer");
    await Bun.sleep(10);
    expect(ids).toEqual(["conv-agy-1"]);
    expect(calls[0]!.args).toContain("-p=Eres Gem.\n\n---\n\nhola");

    await session.configure!({ model: "gemini-4-neon-high", effort: null, permissionMode: "auto" });
    session.send("-empieza con guion", "steer");
    await Bun.sleep(10);
    expect(calls[1]!.args).toContain("--conversation");
    expect(calls[1]!.args).toContain("conv-agy-1");
    expect(calls[1]!.args).toContain("gemini-4-neon-high");
    expect(calls[1]!.args).toContain("--mode");
    expect(calls[1]!.args).toContain("auto");
    expect(calls[1]!.args).toContain("-p=-empieza con guion");
  });

  let current: Awaited<ReturnType<typeof startTestHub>> | null = null;
  afterEach(async () => {
    current?.client.close();
    await current?.hub.close();
    current = null;
  });

  test("el hub expone los modelos de agy en models.list con runtime 'agy'", async () => {
    const agy = new AgyRuntime({ executable: "agy", cli: async () => MODELS_OUT });
    current = await startTestHub({ extraRuntimes: { agy: agy as never } });
    const models = (await current.client.request("models.list", {})) as { value: string; runtime?: string }[];
    const agyModels = models.filter((m) => m.runtime === "agy");
    expect(agyModels.length).toBe(8);
    expect(agyModels[0]!.value).toBe("gemini-4-neon-high");
  });
});

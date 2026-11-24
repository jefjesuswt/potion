import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../src/runtime/agent-runtime.ts";
import { FakeRuntime, type FakeSession } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

class ScriptedRuntime implements AgentRuntime {
  readonly capabilities = { steer: true, hubTools: false, liveSettings: false };
  constructor(private readonly answer: (spec: RuntimeStartSpec, prompt: string) => string) {}
  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    return {
      send: (prompt) => {
        queueMicrotask(() => {
          cb.onEvent({ kind: "text", messageId: "m", text: this.answer(spec, prompt) });
          cb.onEvent({ kind: "turn_end", outcome: "success", numTurns: 1, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } });
        });
      },
      interrupt: async () => {},
      stop: () => {},
    };
  }
}

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

async function callTool(session: FakeSession, name: string, args: Record<string, unknown>) {
  const tool = session.spec.hubTools?.find((h: HubTool) => h.name === name);
  if (!tool) throw new Error(`missing tool ${name}`);
  const res = await tool.run(args);
  return { ...res, json: res.isError ? null : JSON.parse(res.text) };
}

function setupJudge(t: { personasDir: string }) {
  mkdirSync(join(t.personasDir, "rex"), { recursive: true });
  writeFileSync(join(t.personasDir, "rex", "persona.yaml"), "id: rex\nname: Rex\nrole: revisor\nruntime: opencode\nmodel: m\n");
  mkdirSync(join(t.personasDir, "ada"), { recursive: true });
  writeFileSync(join(t.personasDir, "ada", "persona.yaml"), "id: ada\nname: Ada\nrole: coordinador\nmodel: haiku\n");
}

function makeJudgeRuntime() {
  return new ScriptedRuntime((_spec, prompt) => {
    const shortIsA = prompt.indexOf("Respuesta corta.") < prompt.indexOf("Respuesta larga.");
    const [a, b] = shortIsA ? [9, 4] : [4, 9];
    return JSON.stringify({
      A: { score: a, reason: a === 9 ? "Directa y clara." : "Demasiado larga." },
      B: { score: b, reason: b === 9 ? "Directa y clara." : "Demasiado larga." },
      winner: shortIsA ? "A" : "B",
    });
  });
}

function scriptedFakeRuntime(answer: (spec: RuntimeStartSpec, prompt: string) => string): FakeRuntime {
  const rt = new FakeRuntime();
  const origStart = rt.start.bind(rt);
  rt.start = (spec, cb) => {
    const handle = origStart(spec, cb);
    const fake = rt.sessions.at(-1)!;
    const origSend = handle.send.bind(handle);
    return {
      ...handle,
      send: (text, mode) => {
        origSend(text, mode);
        if (!spec.hubTools?.length) queueMicrotask(() => fake.reply(answer(spec, text)));
      },
    };
  };
  return rt;
}

describe("protocolo evals.run y evals.list", () => {
  test("evals.run corre con runtimes falsos, persiste en <home>/evals y evals.list filtra por persona", async () => {
    const candidates = scriptedFakeRuntime((spec) => (spec.persona.soul.includes("breve") ? "Respuesta corta." : "Respuesta larga."));
    const hub = await startTestHub({ runtime: candidates, extraRuntimes: { opencode: makeJudgeRuntime() } });
    current = hub;
    setupJudge(hub);

    expect(await hub.client.request("evals.list", {})).toEqual([]);

    const ran = (await hub.client.request("evals.run", {
      task: "Explica un worktree.",
      basePersonaId: "kai",
      variants: [
        { label: "actual", soul: "Extenso." },
        { label: "breve", soul: "Respondes breve." },
      ],
      judgePersonaId: "rex",
      rubric: "Claridad y brevedad.",
    })) as { id: string; createdAt: number; basePersonaId?: string; judgePersonaId?: string; winner: string; scores: { label: string; score: number }[] };

    expect(ran.basePersonaId).toBe("kai");
    expect(ran.judgePersonaId).toBe("rex");
    expect(ran.winner).toBe("breve");
    expect(ran.scores.map((s) => [s.label, s.score])).toEqual([
      ["actual", 4],
      ["breve", 9],
    ]);
    expect(existsSync(join(hub.home, "evals", `${ran.id}.json`))).toBe(true);

    // Archivo corrupto en evals/ no rompe evals.list.
    writeFileSync(join(hub.home, "evals", "roto.json"), "{not-json");
    const older = { ...ran, id: "ev-older", createdAt: ran.createdAt - 1_000 };
    writeFileSync(join(hub.home, "evals", "ev-older.json"), JSON.stringify(older));

    const all = (await hub.client.request("evals.list", {})) as { id: string }[];
    expect(all.map((e) => e.id)).toEqual([ran.id, "ev-older"]);
    const filtered = (await hub.client.request("evals.list", { personaId: "kai" })) as { id: string }[];
    expect(filtered.length).toBe(2);
    expect(await hub.client.request("evals.list", { personaId: "rex" })).toEqual([]);
  });
});

describe("herramienta MCP eval_run en HubToolset", () => {
  test("solo el coordinador recibe eval_run, devuelve resumen compacto y persiste el resultado", async () => {
    const claude = scriptedFakeRuntime((spec) => (spec.persona.soul.includes("breve") ? "Respuesta corta." : "Respuesta larga."));

    const t = await startTestHub({ runtime: claude, extraRuntimes: { opencode: makeJudgeRuntime() }, maxConcurrentSessions: 4 });
    current = t;
    setupJudge(t);

    await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir });
    expect(t.runtime.last.spec.hubTools!.some((h) => h.name === "eval_run")).toBe(false);

    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last;
    expect(ada.spec.hubTools!.some((h) => h.name === "eval_run")).toBe(true);

    const res = await callTool(ada, "eval_run", {
      task: "Explica un worktree.",
      basePersonaId: "kai",
      variants: [
        { label: "actual", soul: "Extenso." },
        { label: "breve", soul: "Respondes breve." },
      ],
      judgePersonaId: "rex",
      rubric: "Claridad.",
    });
    expect(res.isError).toBeUndefined();
    expect(res.json).toMatchObject({
      winner: "breve",
      scores: [
        { label: "actual", score: 4, reason: "Demasiado larga.", outcome: "success" },
        { label: "breve", score: 9, reason: "Directa y clara.", outcome: "success" },
      ],
    });
    // El resumen al coordinador omite output y judgeRaw para ahorrar tokens.
    expect(res.json.scores[0].output).toBeUndefined();
    expect(res.json.judgeRaw).toBeUndefined();

    const listed = (await t.client.request("evals.list", { personaId: "kai" })) as { id: string }[];
    expect(listed.map((e) => e.id)).toEqual([res.json.id]);
    const saved = JSON.parse(readFileSync(join(t.home, "evals", `${res.json.id}.json`), "utf8"));
    expect(saved.basePersonaId).toBe("kai");

    const missing = await callTool(ada, "eval_run", {
      task: "x",
      basePersonaId: "nadie",
      variants: [{ label: "a", soul: "a" }, { label: "b", soul: "b" }],
      judgePersonaId: "rex",
      rubric: "r",
    });
    expect(missing.isError).toBe(true);
    expect(missing.text).toStartWith("not_found:");
    expect(await rejectionOf(t.client.request("evals.run", {
      task: "x", basePersonaId: "nadie", variants: [{ label: "a", soul: "a" }, { label: "b", soul: "b" }], judgePersonaId: "rex", rubric: "r",
    }))).toMatchObject({ code: "not_found" });
  });
});

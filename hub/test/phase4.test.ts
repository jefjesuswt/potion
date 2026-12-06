import { settingsFor } from "../src/sessions/session-service.ts";
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { EvalRunner, parseJudgement } from "../src/evals/eval-runner.ts";
import { PersonaRepository } from "../src/personas/persona-repository.ts";
import { RoleRepository } from "../src/roles/role-repository.ts";
import type { AgentRuntime, AgentSession, RuntimeCallbacks, RuntimeStartSpec } from "../src/runtime/agent-runtime.ts";
import { OpencodeEventMapper } from "../src/runtime/opencode/opencode-event-mapper.ts";
import { OpencodeRuntime, settingsArgs, type OpencodeProcess } from "../src/runtime/opencode/opencode-runtime.ts";
import { opencodeDenyConfig, opencodeRule } from "../src/runtime/opencode/opencode-permissions.ts";
import type { PersonaProfile } from "../src/protocol/index.ts";
import { parseModels, parseUsage } from "../src/runtime/opencode/opencode-info.ts";
import { ModelCatalog } from "../src/models/model-catalog.ts";
import { RuntimeRegistry } from "../src/runtime/runtime-registry.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

const FIXTURE = readFileSync(join(import.meta.dir, "fixtures/opencode-run.jsonl"), "utf8").trim().split("\n");

describe("OpencodeEventMapper (salida real de opencode 2.3)", () => {
  test("herramientas con su resultado, texto, fin de turno con tokens sumados e id de sesión", () => {
    const m = new OpencodeEventMapper();
    const items = FIXTURE.flatMap((l) => m.map(JSON.parse(l)));
    expect(items[0]).toEqual({ type: "runtime_session_id", id: "ses_dfb845ca8ffea2WSds74GLJFsD" });
    const events = items.filter((i) => i.type === "event").map((i) => (i as { event: { kind: string } }).event);
    expect(events.map((e) => e.kind)).toEqual(["tool_use", "tool_result", "tool_use", "tool_result", "text", "turn_end"]);
    expect(events[0]).toMatchObject({ name: "glob", summary: "glob · **/nota.txt" });
    expect(events[4]).toMatchObject({ text: "HOLA" });
    expect(events[5]).toMatchObject({ outcome: "success", numTurns: 3, usage: { inputTokens: 14344, outputTokens: 98, cacheReadTokens: 28288 } });
  });

  test("un error del proveedor (línea real de opencode 1.18) cierra el turno como error y dice por qué", () => {
    const m = new OpencodeEventMapper("ses_x");
    const line = { type: "error", sessionID: "ses_x", error: { name: "APIError", data: { message: "Invalid credential", statusCode: 401 } } };
    expect(m.map(line as never).map((i) => (i as { event: unknown }).event)).toMatchObject([
      { kind: "runtime_error", message: "opencode: Invalid credential" },
      { kind: "turn_end", outcome: "error" },
    ]);
    expect(m.finished).toBe(true);
  });
});

/** Proceso falso: emite las líneas que le digas y termina con el código indicado (o al matarlo). */
function fakeProcess(lines: string[], code = 0, opts: { hold?: boolean; stderr?: string } = {}) {
  let release!: (c: number) => void;
  const exited = new Promise<number>((r) => (release = r));
  let killed = false;
  const proc: OpencodeProcess & { killed: () => boolean } = {
    lines: (async function* () {
      for (const l of lines) yield l;
      if (opts.hold) await exited;
    })(),
    exited,
    stderr: Promise.resolve(opts.stderr ?? ""),
    kill: () => {
      killed = true;
      release(143);
    },
    killed: () => killed,
  };
  if (!opts.hold) queueMicrotask(() => release(code));
  return proc;
}

function opencodeHarness(script: Array<() => ReturnType<typeof fakeProcess>>, major?: number, overrides: Partial<PersonaProfile> = {}) {
  const calls: string[][] = [];
  const envs: (Record<string, string> | undefined)[] = [];
  const procs: ReturnType<typeof fakeProcess>[] = [];
  const runtime = new OpencodeRuntime({
    executable: "opencode",
    major,
    // El mensaje va por stdin: se guarda al final de la llamada para comprobarlo con at(-1).
    spawn: (args, _cwd, stdin, env) => {
      calls.push([...args, stdin]);
      envs.push(env);
      const p = script[calls.length - 1]!();
      procs.push(p);
      return p;
    },
  });
  const events: { kind: string; outcome?: string; message?: string }[] = [];
  const ids: string[] = [];
  const cb: RuntimeCallbacks = {
    onEvent: (e) => events.push(e as never),
    onRuntimeSessionId: (id) => ids.push(id),
    onQuota: () => {},
    onExit: () => {},
    askPermission: async () => ({ behavior: "deny", message: "no" }),
  };
  const { personasDir } = tempHome();
  const persona = { ...new PersonaRepository(personasDir).get("kai")!, runtime: "opencode", model: "opencode-go/deepseek-v4.1-flash", agent: "plan", ...overrides };
  const session = runtime.start({ persona, projectDir: "/tmp", settings: settingsFor(persona), systemPromptAppend: "ERES REX" }, cb);
  return { calls, envs, procs, events, ids, session };
}

describe("OpencodeRuntime", () => {
  test("un /comando va como --command y el resto como sus argumentos; el texto normal, igual que siempre", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE)]);
    h.session.send("/test src/a.ts", "steer");
    await Bun.sleep(5);
    h.session.send("hola", "steer");
    await Bun.sleep(5);
    expect(h.calls[0]!.slice(0, 3)).toEqual(["run", "--command", "test"]);
    expect(h.calls[0]!.at(-1)).toBe("src/a.ts");
    expect(h.calls[1]).not.toContain("--command");
    expect(h.calls[1]!.at(-1)).toContain("ERES REX"); // las instrucciones van con el primer mensaje normal
  });

  test("configure cambia modelo, esfuerzo y modo desde el turno siguiente (cada turno es un proceso)", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE)]);
    h.session.send("uno", "steer");
    await Bun.sleep(5);
    await h.session.configure!({ model: "opencode-go/glm-5.3", effort: "high", permissionMode: "auto" });
    h.session.send("dos", "steer");
    await Bun.sleep(5);
    expect(h.calls[1]).toEqual(expect.arrayContaining(["-m", "opencode-go/glm-5.3", "--variant", "high", "--agent", "plan", "--auto"]));
    // Plan manda sobre el agente de la persona; sin esfuerzo no hay --variant.
    await h.session.configure!({ model: "opencode-go/glm-5.3", effort: null, permissionMode: "plan" });
    h.session.send("tres", "steer");
    await Bun.sleep(5);
    expect(h.calls[2]).not.toContain("--variant");
    expect(h.calls[2]).not.toContain("--auto");
  });

  test("el tools.deny de la persona llega a opencode 2.x como reglas de su agente, con servidor privado", async () => {
    expect(opencodeRule("Bash(git push *)")).toEqual({ action: "shell", resource: "git push *", effect: "deny" });
    expect(opencodeRule("Bash(npm run:*)")?.resource).toBe("npm run *");
    expect(opencodeRule("Write")).toEqual({ action: "edit", resource: "*", effect: "deny" });
    expect(opencodeRule("mcp__potion__board_get")).toBeUndefined();
    expect(opencodeDenyConfig(["mcp__x__y"], "build")).toBeUndefined();

    const tools = { allow: ["Bash"], deny: ["Edit", "Bash(git push *)"] };
    const h = opencodeHarness([() => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE)], 2, { tools, agent: undefined });
    h.session.send("uno", "steer");
    await Bun.sleep(5);
    expect(h.calls[0]).toEqual(expect.arrayContaining(["--agent", "build", "--standalone"]));
    expect(JSON.parse(h.envs[0]!.OPENCODE_CONFIG_CONTENT!)).toEqual({
      agents: { build: { permissions: [{ action: "edit", resource: "*", effect: "deny" }, { action: "shell", resource: "git push *", effect: "deny" }] } },
    });
    // En Plan, las reglas van al agente plan.
    await h.session.configure!({ model: "m/x", effort: null, permissionMode: "plan" });
    h.session.send("dos", "steer");
    await Bun.sleep(5);
    expect(Object.keys(JSON.parse(h.envs[1]!.OPENCODE_CONFIG_CONTENT!).agents)).toEqual(["plan"]);

    // Sin denegaciones, como siempre: el servicio de fondo y sin variable.
    const plain = opencodeHarness([() => fakeProcess(FIXTURE)], 2, { tools: { allow: [], deny: [] } });
    plain.session.send("hola", "steer");
    await Bun.sleep(5);
    expect(plain.calls[0]).not.toContain("--standalone");
    expect(plain.envs[0]).toBeUndefined();
  });

  test("settingsArgs: Plan usa el agente plan; el resto, el de la persona (o ninguno = build)", () => {
    const s = { model: "m/x", effort: null, permissionMode: "default" } as const;
    expect(settingsArgs(s)).toEqual(["-m", "m/x"]);
    expect(settingsArgs({ ...s, permissionMode: "plan" })).toEqual(["-m", "m/x", "--agent", "plan"]);
    expect(settingsArgs({ ...s, effort: "max", permissionMode: "auto" }, "review")).toEqual(["-m", "m/x", "--variant", "max", "--agent", "review", "--auto"]);
  });

  test("listModels con la salida real de `opencode models --verbose`: nombre y esfuerzos de cada modelo; el catálogo los marca con su runtime", async () => {
    const out = readFileSync(join(import.meta.dir, "fixtures/opencode-models-verbose.txt"), "utf8");
    const calls: string[][] = [];
    const models = await new OpencodeRuntime({ executable: "opencode", cli: async (args) => (calls.push(args), out) }).listModels();
    expect(calls).toEqual([["models", "--verbose"]]);
    expect(models).toEqual([
      { value: "opencode-go/beam-free", displayName: "Beam Free", efforts: ["low", "medium", "high", "xhigh", "max"] },
      { value: "opencode-go/claude-haiku-5-5", displayName: "Claude Haiku 5.5", efforts: expect.arrayContaining(["low", "high"]) },
    ]);
    // opencode 2.3 quitó --verbose (imprime la ayuda): se cae a `opencode models`, que da solo los ids.
    const v23: string[][] = [];
    const plain = await new OpencodeRuntime({
      executable: "opencode",
      cli: async (args) => (v23.push(args), args.includes("--verbose") ? "DESCRIPTION\n  List all available models\n" : "opencode-go/glm-5.3\nopencode-go/deepseek-v4.1-flash\n"),
    }).listModels();
    expect(v23).toEqual([["models", "--verbose"], ["models"]]);
    expect(plain.map((m) => m.value)).toEqual(["opencode-go/glm-5.3", "opencode-go/deepseek-v4.1-flash"]);
    expect(parseModels("opencode/raro\nno es json\n")).toEqual([{ value: "opencode/raro", displayName: "raro", efforts: [] }]);
    // Cada modelo trae sus variantes: "none" y "minimal" se ofrecen; "thinking" (sin nivel de Potion), no.
    const hy = `opencode-go/hy4\n${JSON.stringify({ name: "Hy4", variants: { none: {}, high: {}, thinking: {} } })}\n`;
    expect(parseModels(hy)).toEqual([{ value: "opencode-go/hy4", displayName: "Hy4", efforts: ["none", "high"] }]);
    const catalog = new ModelCatalog();
    catalog.update(models, "opencode");
    catalog.update([{ value: "opus", displayName: "Opus", efforts: [] }]);
    expect(catalog.list().map((m) => [m.value, m.runtime])).toEqual([
      ["opus", undefined],
      ["opencode-go/beam-free", "opencode"],
      ["opencode-go/claude-haiku-5-5", "opencode"],
    ]);
  });

  test("el catálogo espera la carga inicial de otros runtimes antes de responder (la app conectada al arrancar)", async () => {
    const catalog = new ModelCatalog();
    catalog.loading = Bun.sleep(20).then(() => catalog.update([{ value: "opencode/x", displayName: "X", efforts: [] }], "opencode"));
    expect((await catalog.ready()).map((m) => m.value)).toContain("opencode/x");
  });

  test("usage: consulta la base de opencode por ventanas y lee su TSV (la cabecera se ignora)", async () => {
    const tsv = ["'5h'\tcoalesce(...)\tcoalesce(...)", "5h\t274583\t0.12", "7d\t900000\t1.5", ""].join("\n");
    const calls: string[][] = [];
    const usage = await new OpencodeRuntime({ executable: "opencode", cli: async (args) => (calls.push(args), tsv) }).usage();
    expect(calls[0]![0]).toBe("db");
    expect(calls[0]![1]).toContain("union all");
    expect(usage).toEqual({ fiveHour: { tokens: 274583, costUsd: 0.12 }, sevenDay: { tokens: 900000, costUsd: 1.5 } });
    expect(parseUsage("")).toEqual({ fiveHour: { tokens: 0, costUsd: 0 }, sevenDay: { tokens: 0, costUsd: 0 } });
  });

  test("primer turno con modelo, agente y prompt de persona; el siguiente reanuda con -s y sin repetir el prompt", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE)]);
    h.session.send("lee nota.txt", "steer");
    await Bun.sleep(5);
    h.session.send("otra vez", "steer");
    await Bun.sleep(5);
    expect(h.calls[0]).toEqual(expect.arrayContaining(["run", "--format", "json", "-m", "opencode-go/deepseek-v4.1-flash", "--agent", "plan"]));
    // Sin --title: el título lo genera opencode y el hub lo recoge (SessionTitler).
    expect(h.calls[0]).not.toContain("--title");
    // Su carpeta va por --dir: opencode no respeta el cwd del proceso.
    expect(h.calls[0]!.join(" ")).toContain("--dir /tmp");
    expect(h.calls[0]!.at(-1)).toBe("ERES REX\n\n---\n\nlee nota.txt");
    expect(h.calls[1]).toEqual(expect.arrayContaining(["-s", "ses_dfb845ca8ffea2WSds74GLJFsD"]));
    expect(h.calls[1]!.at(-1)).toBe("otra vez");
    expect(h.ids).toEqual(["ses_dfb845ca8ffea2WSds74GLJFsD"]);
  });

  test("sin steer: un mensaje durante el turno espera al siguiente", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE.slice(0, 2), 0, { hold: true }), () => fakeProcess(FIXTURE)]);
    h.session.send("uno", "steer");
    h.session.send("dos", "steer");
    await Bun.sleep(5);
    expect(h.calls.length).toBe(1);
    h.procs[0]!.kill();
    await Bun.sleep(10);
    expect(h.calls.length).toBe(2);
    expect(h.calls[1]!.at(-1)).toBe("dos");
  });

  test("interrupt mata el proceso y cierra el turno como interrupted; un fallo cierra como error con el motivo", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE.slice(0, 2), 0, { hold: true }), () => fakeProcess([], 1, { stderr: "ProviderError: sin cuota" })]);
    h.session.send("largo", "steer");
    await Bun.sleep(5);
    await h.session.interrupt();
    await Bun.sleep(5);
    expect(h.procs[0]!.killed()).toBe(true);
    expect(h.events.at(-1)).toMatchObject({ kind: "turn_end", outcome: "interrupted" });

    h.session.send("otro", "steer");
    await Bun.sleep(10);
    expect(h.events.slice(-2)).toMatchObject([{ kind: "runtime_error", message: "opencode exited with code 1: ProviderError: sin cuota" }, { kind: "turn_end", outcome: "error" }]);
  });
});

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("registro de runtimes en el hub", () => {
  test("una persona con runtime opencode no ocupa hueco de Claude ni recibe herramientas del hub; un runtime desconocido da invalid_persona", async () => {
    const opencode = new FakeRuntime({ capabilities: { steer: false, hubTools: false } });
    current = await startTestHub({ maxConcurrentSessions: 1, extraRuntimes: { opencode } });
    const t = current;
    mkdirSync(join(t.personasDir, "rex"), { recursive: true });
    writeFileSync(join(t.personasDir, "rex", "persona.yaml"), "id: rex\nname: Rex\nrole: revisor\nruntime: opencode\nmodel: opencode-go/deepseek-v4.1-flash\nagent: plan\n");
    mkdirSync(join(t.personasDir, "raro"), { recursive: true });
    writeFileSync(join(t.personasDir, "raro", "persona.yaml"), "id: raro\nname: Raro\nrole: worker\nruntime: gemini\nmodel: x\n");

    await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir }); // ocupa el único hueco
    const rex = (await t.client.request("session.start", { personaId: "rex", projectDir: t.projectDir })) as { state: string };
    expect(rex.state).toBe("idle");
    expect(opencode.last.spec.hubTools).toEqual([]);
    expect(opencode.last.spec.systemPromptAppend).not.toContain("Herramientas de Potion");
    expect(await rejectionOf(t.client.request("session.start", { personaId: "raro", projectDir: t.projectDir }))).toMatchObject({ code: "invalid_persona" });
  });
});

/** Runtime que responde con un texto fijo por persona y guarda lo que recibió. */
class ScriptedRuntime implements AgentRuntime {
  readonly capabilities = { steer: true, hubTools: false, liveSettings: false };
  readonly prompts: { soul: string; system: string; prompt: string; dir: string }[] = [];
  constructor(private readonly answer: (spec: RuntimeStartSpec, prompt: string) => string) {}
  start(spec: RuntimeStartSpec, cb: RuntimeCallbacks): AgentSession {
    return {
      send: (prompt) => {
        this.prompts.push({ soul: spec.persona.soul, system: spec.systemPromptAppend, prompt, dir: spec.projectDir });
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

describe("eval a ciegas de dos soul.md", () => {
  function setup(random: number) {
    const { personasDir, home } = tempHome();
    mkdirSync(join(personasDir, "rex"), { recursive: true });
    writeFileSync(join(personasDir, "rex", "persona.yaml"), "id: rex\nname: Rex\nrole: revisor\nruntime: opencode\nmodel: m\n");
    const candidates = new ScriptedRuntime((spec) => (spec.persona.soul.includes("breve") ? "Respuesta corta." : "Respuesta larga con ejemplos."));
    // El juez prefiere siempre la respuesta corta, esté en A o en B.
    const judge = new ScriptedRuntime((_s, prompt) => {
      const shortIsA = prompt.indexOf("Respuesta corta.") < prompt.indexOf("Respuesta larga");
      const [a, b] = shortIsA ? [9, 4] : [4, 9];
      return `Mi análisis {no es JSON}. {"A":{"score":${a},"reason":"r${a}"},"B":{"score":${b},"reason":"r${b}"},"winner":"${shortIsA ? "A" : "B"}"}`;
    });
    const runner = new EvalRunner({
      personas: new PersonaRepository(personasDir),
      roles: new RoleRepository([join(import.meta.dir, "../../roles")]),
      runtimes: new RuntimeRegistry({ claude: candidates, opencode: judge }),
      storeDir: join(home, "evals"),
      random: () => random,
      newId: () => "ev1",
    });
    const req = {
      task: "Explica en pocas líneas qué es un git worktree.",
      files: { "docs/notas.md": "contexto" },
      basePersonaId: "kai",
      variants: [
        { label: "soul-breve", soul: "Respondes breve." },
        { label: "soul-detallado", soul: "Respondes con detalle y ejemplos." },
      ] as [{ label: string; soul: string }, { label: string; soul: string }],
      judgePersonaId: "rex",
      rubric: "Claridad y brevedad.",
    };
    return { runner, req, candidates, judge, home };
  }

  for (const random of [0.1, 0.9]) {
    test(`el juez no ve souls ni etiquetas, y la nota vuelve a la variante correcta (orden ${random < 0.5 ? "A=breve" : "A=detallado"})`, async () => {
      const { runner, req, candidates, judge, home } = setup(random);
      const r = await runner.run(req);
      expect(r.winner).toBe("soul-breve");
      expect(r.scores.map((s) => [s.label, s.score])).toEqual([
        ["soul-breve", 9],
        ["soul-detallado", 4],
      ]);
      // Las candidatas reciben la tarea tal cual, cada una en su carpeta limpia con los archivos de la tarea.
      expect(candidates.prompts.map((p) => p.prompt)).toEqual([req.task, req.task]);
      expect(candidates.prompts[0]!.dir).not.toBe(candidates.prompts[1]!.dir);
      expect(existsSync(join(candidates.prompts[0]!.dir, "docs/notas.md"))).toBe(true);
      for (const p of candidates.prompts) expect(`${p.system}\n${p.prompt}`.toLowerCase()).not.toMatch(/eval|candidat|variante/);
      // El juez no ve ni los souls ni las etiquetas reales.
      const jp = judge.prompts[0]!.prompt;
      for (const hidden of ["soul-breve", "soul-detallado", "Respondes breve", "Respondes con detalle"]) expect(jp).not.toContain(hidden);
      expect(JSON.parse(readFileSync(join(home, "evals", "ev1.json"), "utf8")).blindMapping).toEqual(r.blindMapping);
      // El orden se baraja de verdad: con este azar, la variante que el juez ve como "A" cambia.
      expect(r.blindMapping.A).toBe(random < 0.5 ? "soul-breve" : "soul-detallado");
      // Las candidatas corren sin la memoria de la persona base (Kai tiene un MEMORY.md).
      for (const p of candidates.prompts) expect(p.system).not.toContain("Memoria de Kai");
    });
  }

  test("parseJudgement: toma el último JSON válido y rechaza lo que no cumple", () => {
    expect(parseJudgement('texto {"x":1} y {"A":{"score":7,"reason":"a"},"B":{"score":3,"reason":"b"},"winner":"A"}').winner).toBe("A");
    expect(() => parseJudgement('{"A":{"score":11,"reason":""},"B":{"score":1,"reason":""},"winner":"A"}')).toThrow("requested JSON");
    expect(() => parseJudgement("sin json")).toThrow("requested JSON");
  });
});

describe("opencode 2.x (sin --dir, --variant ni --command)", () => {
  test("el turno no lleva --dir ni --command: la carpeta es el cwd y el /comando va como texto", async () => {
    const h = opencodeHarness([() => fakeProcess(FIXTURE), () => fakeProcess(FIXTURE)], 2);
    h.session.send("lee nota.txt", "steer");
    await Bun.sleep(5);
    h.session.send("/review el diff", "steer");
    await Bun.sleep(5);
    expect(h.calls[0]).not.toContain("--dir");
    expect(h.calls[0]!.at(-1)).toBe("ERES REX\n\n---\n\nlee nota.txt");
    expect(h.calls[1]).not.toContain("--command");
    expect(h.calls[1]!.at(-1)).toBe("/review el diff");
  });

  test("parsea la versión mayor", async () => {
    const { parseOpencodeMajor } = await import("../src/runtime/opencode/opencode-version.ts");
    expect(parseOpencodeMajor("opencode v2.3.0\n")).toBe(2);
    expect(parseOpencodeMajor("1.19.0\n")).toBe(1);
    expect(parseOpencodeMajor("")).toBe(1);
  });

  test("el esfuerzo va en el modelo y no hay --variant", async () => {
    const { settingsArgs } = await import("../src/runtime/opencode/opencode-runtime.ts");
    const s = { model: "opencode-go/glm-5.3", effort: "high" as const, permissionMode: "default" as const };
    expect(settingsArgs(s, undefined, 2)).toEqual(["-m", "opencode-go/glm-5.3#high"]);
    expect(settingsArgs(s, undefined, 1)).toEqual(["-m", "opencode-go/glm-5.3", "--variant", "high"]);
    expect(settingsArgs({ ...s, model: "default" }, undefined, 2)).toEqual([]);
  });
});

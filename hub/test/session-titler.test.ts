import { describe, expect, test } from "bun:test";
import type { AgentRuntime } from "../src/runtime/agent-runtime.ts";
import { opencodeTitle } from "../src/runtime/opencode/opencode-runtime.ts";
import { cleanTitle, SessionTitler, type AskModel } from "../src/sessions/session-titler.ts";
import { openDatabase } from "../src/store/database.ts";
import { SessionRepository, type SessionRecord } from "../src/store/session-repository.ts";

const record = (id: string, runtimeSessionId: string | null = "rt-1"): SessionRecord => ({
  id, personaId: "nova", projectDir: "/p", title: "Nova · arregla el login que falla con emails", state: "idle",
  runtimeSessionId, parentSessionId: null, model: "m", effort: null, permissionMode: "default", createdAt: 1, updatedAt: 1,
});

const runtime = (extra: Partial<AgentRuntime> = {}): AgentRuntime =>
  ({ capabilities: { steer: true, hubTools: false, liveSettings: false }, start: () => { throw new Error("no"); }, ...extra }) as AgentRuntime;

function setup(opts: { runtimes: Record<string, AgentRuntime>; ask: AskModel; autoTitle?: boolean }) {
  const repo = new SessionRepository(openDatabase(":memory:"));
  repo.insert(record("s1"), opts.autoTitle ?? true);
  const emitted: unknown[] = [];
  const titler = new SessionTitler({
    sessions: repo,
    runtimes: { find: (n) => opts.runtimes[n] },
    personas: { get: () => ({ name: "Nova", runtime: "claude" }) as never },
    firstMessage: () => "arregla el login que falla con emails",
    bus: { emit: (_t: string, p: unknown) => void emitted.push(p) } as never,
    ask: opts.ask,
  });
  return { repo, titler, emitted };
}

describe("títulos de sesión", () => {
  test("cleanTitle limpia comillas, prefijos y puntuación, y rechaza lo que no parece un título", () => {
    expect(cleanTitle('"Arreglar login con emails."\n')).toBe("Arreglar login con emails");
    expect(cleanTitle("Title: **Fix email login**")).toBe("Fix email login");
    expect(cleanTitle("")).toBeUndefined();
    expect(cleanTitle("esto es una respuesta larga que no es un título y sigue y sigue sin parar")).toBeUndefined();
  });

  test("opencodeTitle lee el de la sesión e ignora el de por defecto", () => {
    const json = JSON.stringify([{ id: "a", title: "Login con emails" }, { id: "b", title: "New session - 2026-11-24T10:00" }]);
    expect(opencodeTitle(json, "a")).toBe("Login con emails");
    expect(opencodeTitle(json, "b")).toBeUndefined();
    expect(opencodeTitle("no json", "a")).toBeUndefined();
  });

  test("usa el título del runtime si lo tiene, y avisa a la app", async () => {
    const asked: string[] = [];
    const { repo, titler, emitted } = setup({
      runtimes: { claude: runtime({ sessionTitle: async () => "Login con emails" }) },
      ask: async (_r, name) => (asked.push(name), "Otro"),
    });
    await titler.onTurnEnd("s1");
    expect(repo.get("s1")!.title).toBe("Nova · Login con emails");
    expect(asked).toEqual([]);
    expect(emitted).toEqual([{ sessionId: "s1", state: "idle", title: "Nova · Login con emails" }]);
  });

  test("sin título del runtime: opencode gratis → agy hydrogen → haiku, saltando lo que falla o no está", async () => {
    const asked: string[] = [];
    const { repo, titler } = setup({
      runtimes: {
        claude: runtime(),
        opencode: runtime({ listModels: async () => [{ value: "opencode/beam-free", label: "Beam" }] as never }),
      },
      ask: async (_r, name, model) => {
        asked.push(`${name}:${model}`);
        return name === "claude" ? "Arreglar el login" : "";
      },
    });
    await titler.onTurnEnd("s1");
    expect(asked).toEqual(["opencode:opencode/beam-free", "claude:haiku"]);
    expect(repo.get("s1")!.title).toBe("Nova · Arreglar el login");
  });

  test("solo una vez por sesión, y nunca si el título lo dio quien la creó", async () => {
    let calls = 0;
    const ask: AskModel = async () => (calls++, "Título nuevo");
    const auto = setup({ runtimes: { claude: runtime() }, ask });
    await auto.titler.onTurnEnd("s1");
    await auto.titler.onTurnEnd("s1");
    expect(calls).toBe(1);

    const fixed = setup({ runtimes: { claude: runtime() }, ask, autoTitle: false });
    await fixed.titler.onTurnEnd("s1");
    expect(fixed.repo.get("s1")!.title).toBe("Nova · arregla el login que falla con emails");
    expect(calls).toBe(1);
  });
});

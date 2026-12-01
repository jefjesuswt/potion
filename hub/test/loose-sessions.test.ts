import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AgyLooseSource, parseWorkspaceUri } from "../src/loose/agy-loose-source.ts";
import { ClaudeLooseSource, type ClaudeSessionSdk } from "../src/loose/claude-loose-source.ts";
import { collectRecentDirs } from "../src/loose/default-sources.ts";
import { LooseSessionService } from "../src/loose/loose-session-service.ts";
import { OpencodeLooseSource } from "../src/loose/opencode-loose-source.ts";
import { buildLoosePersona } from "../src/personas/loose-personas.ts";
import { PersonaError, PersonaRepository } from "../src/personas/persona-repository.ts";
import type { ClientResponse, LooseHistory, LooseSession, SessionSummary } from "../src/protocol/index.ts";
import { AgyRuntime, type SpawnAgy } from "../src/runtime/agy/agy-runtime.ts";
import { buildClaudeOptions } from "../src/runtime/claude/claude-runtime.ts";
import { OpencodeRuntime, type OpencodeProcess, type SpawnOpencode } from "../src/runtime/opencode/opencode-runtime.ts";
import { LaunchSpecBuilder } from "../src/sessions/launch-spec.ts";
import { openDatabase } from "../src/store/database.ts";
import { SessionRepository } from "../src/store/session-repository.ts";
import { FolderBrowser } from "../src/workspace/folder-browser.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

function fakeOpencodeProcess(lines: string[]): OpencodeProcess {
  return {
    lines: (async function* () {
      for (const l of lines) yield l;
    })(),
    exited: Promise.resolve(0),
    stderr: Promise.resolve(""),
    kill: () => {},
  };
}

describe("personas implícitas sueltas", () => {
  test("PersonaRepository ofrece loose-* solo para los runtimes instalados y nunca en list()", () => {
    const { personasDir } = tempHome();
    const installed = new Set<string>(["claude", "agy"]);
    const repo = new PersonaRepository(personasDir, undefined, () => installed);

    const claude = repo.get("loose-claude");
    expect(claude).toMatchObject({ id: "loose-claude", name: "Claude Code", runtime: "claude", model: "default", role: "", soul: "", memoryIndex: "", loose: true });
    expect(repo.get("loose-agy")).toMatchObject({ id: "loose-agy", name: "Antigravity", runtime: "agy", loose: true });
    expect(repo.get("loose-opencode")).toBeNull();

    installed.add("opencode");
    expect(repo.get("loose-opencode")).toMatchObject({ id: "loose-opencode", name: "opencode", runtime: "opencode", loose: true });

    // personas.list nunca devuelve personas sueltas, y no se pueden editar ni sobrescribir.
    expect(repo.list().some((p) => p.id.startsWith("loose-"))).toBe(false);
    expect(repo.profile("loose-claude")).toBeNull();
    expect(() =>
      repo.save(
        { id: "loose-claude", name: "Hack", role: "worker", runtime: "claude", model: "sonnet", permissionMode: "default", tools: { allow: [], deny: [] }, maxTurns: 10, soul: "", memory: "" },
        true,
      ),
    ).toThrow(PersonaError);
  });

  test("LaunchSpecBuilder omite alma, memoria, rol y herramientas del hub para personas sueltas", () => {
    let roleLookups = 0;
    let toolLookups = 0;
    const builder = new LaunchSpecBuilder(
      { get: () => (++roleLookups, { id: "x", name: "X", hubTools: [], denyTools: ["Bash"], instructions: "role" }) } as never,
      { forSession: () => (++toolLookups, [{ name: "t", description: "", input: {}, run: async () => ({ text: "" }) }]) } as never,
      { read: () => "Perfil del usuario" },
    );
    const persona = buildLoosePersona("claude");
    const spec = builder.build(
      {
        id: "s1", personaId: persona.id, kind: "loose", runtime: "claude", projectDir: "/tmp/p",
        title: "Copy of X", state: "starting", runtimeSessionId: null, parentSessionId: null,
        model: "default", effort: null, permissionMode: "default", createdAt: 1, updatedAt: 1,
      },
      persona,
      { steer: true, hubTools: true, liveSettings: true },
      { resumeId: "orig-1", fork: true },
    );
    expect(roleLookups).toBe(0);
    expect(toolLookups).toBe(0);
    expect(spec.systemPromptAppend).toBe("");
    expect(spec.hubTools).toBeUndefined();
    expect(spec.extraDeniedTools).toBeUndefined();
    expect(spec.mcpServers).toBeUndefined();
    expect(spec.resumeId).toBe("orig-1");
    expect(spec.fork).toBe(true);
  });
});

describe("runtimes con sesiones sueltas y fork", () => {
  test("Claude: buildClaudeOptions pasa resume, forkSession y settingSources del usuario sin alma ni memoryDir", () => {
    const persona = buildLoosePersona("claude");
    const options = buildClaudeOptions(
      {
        persona,
        projectDir: "/tmp/repo",
        settings: { model: "default", effort: null, permissionMode: "default" },
        systemPromptAppend: "",
        resumeId: "cc-orig",
        fork: true,
      },
      { executable: "claude", settingSources: [] },
      async () => ({ behavior: "deny", message: "no" }),
    );
    expect(options.resume).toBe("cc-orig");
    expect(options.forkSession).toBe(true);
    expect(options.settingSources).toEqual(["user", "project", "local"]);
    expect(options.systemPrompt).toEqual({ type: "preset", preset: "claude_code" });
    expect(options.additionalDirectories).toBeUndefined();
    expect(options.model).toBeUndefined();
    expect(options.mcpServers).toBeUndefined();
  });

  test("opencode: usa --session <id> --fork en el primer turno y continúa la copia en los siguientes", async () => {
    const calls: { args: string[]; stdin: string }[] = [];
    const spawn: SpawnOpencode = (args, _cwd, stdin) => {
      calls.push({ args, stdin });
      const sid = calls.length === 1 ? "ses_copy_99" : "ses_copy_99";
      return fakeOpencodeProcess([
        JSON.stringify({ type: "text", sessionID: sid, part: { id: "p1", messageID: "m1", text: "ok" } }),
        JSON.stringify({ type: "step_finish", sessionID: sid, part: { reason: "stop" } }),
      ]);
    };
    const rt = new OpencodeRuntime({ executable: "opencode", spawn });
    const reportedIds: string[] = [];
    const session = rt.start(
      {
        persona: buildLoosePersona("opencode"),
        projectDir: "/tmp/proj",
        settings: { model: "default", effort: null, permissionMode: "default" },
        systemPromptAppend: "",
        resumeId: "ses_orig_1",
        fork: true,
      },
      {
        onEvent: () => {},
        onRuntimeSessionId: (id) => reportedIds.push(id),
        onQuota: () => {},
        onExit: () => {},
        askPermission: async () => ({ behavior: "deny", message: "no" }),
      },
    );

    session.send("primer turno en la copia", "steer");
    await Bun.sleep(15);
    expect(calls[0]!.args).toContain("--session");
    expect(calls[0]!.args).toContain("ses_orig_1");
    expect(calls[0]!.args).toContain("--fork");
    expect(calls[0]!.args).not.toContain("-m");
    expect(calls[0]!.stdin).toBe("primer turno en la copia");
    expect(reportedIds).toEqual(["ses_copy_99"]);

    session.send("segundo turno", "steer");
    await Bun.sleep(15);
    expect(calls[1]!.args).toContain("-s");
    expect(calls[1]!.args).toContain("ses_copy_99");
    expect(calls[1]!.args).not.toContain("--fork");
    expect(calls[1]!.args).not.toContain("ses_orig_1");
  });

  test("agy: continúa con --conversation <id> y omite --model cuando es default", async () => {
    const calls: string[][] = [];
    const spawn: SpawnAgy = (args) => {
      calls.push(args);
      return {
        lines: (async function* () {
          yield JSON.stringify({ event: "result", result: { status: "COMPLETED" } });
        })(),
        exited: Promise.resolve(0),
        stderr: Promise.resolve(""),
        kill: () => {},
      };
    };
    const rt = new AgyRuntime({ executable: "agy", spawn });
    const session = rt.start(
      {
        persona: buildLoosePersona("agy"),
        projectDir: "/tmp/proj",
        settings: { model: "default", effort: null, permissionMode: "default" },
        systemPromptAppend: "",
        resumeId: "conv-agy-12",
      },
      {
        onEvent: () => {},
        onRuntimeSessionId: () => {},
        onQuota: () => {},
        onExit: () => {},
        askPermission: async () => ({ behavior: "deny", message: "no" }),
      },
    );
    session.send("hola", "steer");
    await Bun.sleep(15);
    expect(calls[0]).toEqual(["--output-format", "stream-json", "--conversation", "conv-agy-12", "-p=hola"]);
  });
});

describe("fuentes por runtime (solo lectura)", () => {
  test("ClaudeLooseSource: lista con prioridad de título y lee historial simplificado con SDK falso", async () => {
    const sdkCalls: unknown[] = [];
    const sdk: ClaudeSessionSdk = {
      listSessions: async () => [
        { sessionId: "c1", summary: "Auto summary", customTitle: "Mi título", firstPrompt: "prompt 1", cwd: "/repo/a", gitBranch: "main", lastModified: 2000, createdAt: 1000 },
        { sessionId: "c2", summary: "", firstPrompt: "Arregla el bug", cwd: "/repo/b", lastModified: 3000 },
      ],
      getSessionInfo: async (id) => (id === "c1" ? { sessionId: "c1", summary: "Auto summary", customTitle: "Mi título", cwd: "/repo/a", lastModified: 2000 } : undefined),
      getSessionMessages: async (id, opts) => {
        sdkCalls.push({ id, opts });
        if (id !== "c1") return [];
        return [
          { type: "user", uuid: "u1", session_id: "c1", parent_tool_use_id: null, parent_agent_id: null, message: { role: "user", content: "Hola" } },
          { type: "user", uuid: "u2", session_id: "c1", parent_tool_use_id: null, parent_agent_id: null, message: { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "ok" }] } },
          {
            type: "assistant", uuid: "a1", session_id: "c1", parent_tool_use_id: null, parent_agent_id: null,
            message: { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "Read" }, { type: "text", text: "Listo" }] },
          },
        ];
      },
    };
    const source = new ClaudeLooseSource(sdk);
    const list = await source.list();
    expect(list).toEqual([
      { runtime: "claude", id: "c2", title: "Arregla el bug", projectDir: "/repo/b", updatedAt: 3000, canFork: true },
      { runtime: "claude", id: "c1", title: "Mi título", projectDir: "/repo/a", gitBranch: "main", updatedAt: 2000, createdAt: 1000, canFork: true },
    ]);
    expect(await source.list({ limit: 1 })).toHaveLength(1);

    const history = await source.history("c1", { limit: 10, offset: 0 });
    expect(history).toEqual({
      messages: [
        { role: "user", text: "Hola" },
        { role: "assistant", text: "Listo" },
      ],
    });
    expect(await source.history("no-existe")).toBeNull();
    expect(sdkCalls[0]).toEqual({ id: "c1", opts: { dir: undefined, limit: 10, offset: 0 } });
  });

  test("OpencodeLooseSource: recorre carpetas recientes sin repetir, deduplica sesiones y lee export", async () => {
    const cliCalls: { args: string[]; cwd?: string }[] = [];
    const source = new OpencodeLooseSource({
      recentDirs: () => ["/repo/a", "/repo/b", "/repo/a", "/repo/broken"],
      cli: async (args, cwd) => {
        cliCalls.push({ args, cwd });
        if (args[1] === "list") {
          if (cwd === "/repo/a") {
            return JSON.stringify([
              { id: "ses_1", title: "Login fix", directory: "/repo/a", updated: 5000, created: 4000 },
              { id: "ses_shared", title: "Old copy", directory: "/repo/a", updated: 1000 },
            ]);
          }
          if (cwd === "/repo/b") {
            return JSON.stringify([
              { id: "ses_shared", title: "Newer copy", directory: "/repo/b", updated: 6000 },
            ]);
          }
          return null; // /repo/broken falla y no corta las demás
        }
        if (args[1] === "export" && args[2] === "ses_1") {
          return `Exporting session: ses_1\n${JSON.stringify({
            info: { id: "ses_1", title: "Login fix", directory: "/repo/a", time: { updated: 5000 } },
            messages: [
              { info: { role: "user", time: { created: 4001 } }, parts: [{ type: "text", text: "Revisa auth.ts" }] },
              { info: { role: "assistant", time: { created: 4005 } }, parts: [{ type: "tool", tool: "read" }] },
              { info: { role: "assistant", time: { created: 4010 } }, parts: [{ type: "text", text: "Encontré el fallo" }] },
            ],
          })}`;
        }
        return null;
      },
    });

    const list = await source.list();
    // /repo/a no se consultó dos veces
    expect(cliCalls.filter((c) => c.args[1] === "list").map((c) => c.cwd)).toEqual(["/repo/a", "/repo/b", "/repo/broken"]);
    expect(list).toEqual([
      { runtime: "opencode", id: "ses_shared", title: "Newer copy", projectDir: "/repo/b", updatedAt: 6000, canFork: true },
      { runtime: "opencode", id: "ses_1", title: "Login fix", projectDir: "/repo/a", updatedAt: 5000, createdAt: 4000, canFork: true },
    ]);

    expect(await source.history("ses_1")).toEqual({
      messages: [
        { role: "user", text: "Revisa auth.ts", at: 4001 },
        { role: "assistant", text: "Encontré el fallo", at: 4010 },
      ],
    });
    expect(await source.history("ses_1", { offset: 1, limit: 1 })).toEqual({
      messages: [{ role: "assistant", text: "Encontré el fallo", at: 4010 }],
    });
    expect(await source.history("ses_missing")).toBeNull();
  });

  test("collectRecentDirs junta sesiones del hub y FolderBrowser sin duplicar ni incluir chatsDir", () => {
    const root = mkdtempSync(join(tmpdir(), "potion-recent-"));
    const projA = join(root, "proj-a");
    const projB = join(root, "proj-b");
    const chats = join(root, "chats");
    mkdirSync(projA);
    mkdirSync(projB);
    mkdirSync(chats);

    const db = openDatabase(":memory:");
    const repo = new SessionRepository(db);
    repo.insert({
      id: "s1", personaId: "kai", kind: "persona", runtime: "claude", projectDir: projA, title: "A",
      state: "idle", runtimeSessionId: null, parentSessionId: null, model: "sonnet", effort: null,
      permissionMode: "default", createdAt: 1, updatedAt: 2,
    });
    repo.insert({
      id: "s2", personaId: "kai", kind: "persona", runtime: "claude", projectDir: chats, title: "Chat",
      state: "idle", runtimeSessionId: null, parentSessionId: null, model: "sonnet", effort: null,
      permissionMode: "default", createdAt: 1, updatedAt: 3,
    });
    const browser = new FolderBrowser(root);
    browser.list(projA);
    browser.list(projB);

    expect(collectRecentDirs(repo, browser, chats)).toEqual([projA, projB]);
    db.close();
  });

  test("AgyLooseSource: lee SQLite en solo lectura, usa preview si title viene vacío y devuelve historial partial", async () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-agy-db-"));
    const dbPath = join(dir, "conversation_summaries.db");
    const setupDb = new Database(dbPath, { create: true });
    setupDb.run(`
      CREATE TABLE conversation_summaries (
        conversation_id TEXT PRIMARY KEY,
        title TEXT,
        preview TEXT,
        step_count INTEGER,
        last_modified_time INTEGER,
        workspace_uris TEXT,
        not_fully_idle INTEGER
      )
    `);
    setupDb.run(
      `INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ["conv-1", "", "Fix Android crash on resume", 12, 1763999000, '["file:///home/user/coding/potion"]', 1],
    );
    setupDb.run(
      `INSERT INTO conversation_summaries VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ["conv-2", "Refactor tests", "Let's clean up unit tests", 4, 1763998000000, "file:///home/user/coding/kitto", 0],
    );
    setupDb.close();

    // Lo marcamos de solo lectura a nivel de archivo para comprobar que nunca intenta escribir.
    chmodSync(dbPath, 0o444);
    const before = statSync(dbPath);
    try {
      const source = new AgyLooseSource(dbPath);
      const list = await source.list();
      expect(list).toEqual([
        { runtime: "agy", id: "conv-1", title: "Fix Android crash on resume", projectDir: "/home/user/coding/potion", updatedAt: 1763999000000, canFork: false, inUse: true },
        { runtime: "agy", id: "conv-2", title: "Refactor tests", projectDir: "/home/user/coding/kitto", updatedAt: 1763998000000, canFork: false, inUse: false },
      ]);
      expect(await source.history("conv-1")).toEqual({
        messages: [{ role: "user", text: "Fix Android crash on resume", at: 1763999000000 }],
        partial: true,
      });
      expect(await source.history("conv-unknown")).toBeNull();

      const after = statSync(dbPath);
      expect(after.size).toBe(before.size);
      expect(after.mtimeMs).toBe(before.mtimeMs);
    } finally {
      chmodSync(dbPath, 0o644);
    }

    expect(parseWorkspaceUri('["file:///C:/Users/dev/app"]')).toBe("C:/Users/dev/app");
    expect(await new AgyLooseSource(join(dir, "missing.db")).list()).toEqual([]);
  });
});

describe("LooseSessionService y protocolo WebSocket del hub", () => {
  let current: Awaited<ReturnType<typeof startTestHub>> | null = null;
  afterEach(async () => {
    current?.client.close();
    await current?.hub.close();
    current = null;
  });

  test("loose.list, loose.history y loose.continue (fork en claude/opencode, error fork en agy y here en agy)", async () => {
    const claudeRt = new FakeRuntime();
    const opencodeRt = new FakeRuntime({ capabilities: { steer: false, hubTools: false } });
    const agyRt = new FakeRuntime({ capabilities: { steer: false, hubTools: false } });
    const dirs = tempHome();

    const claudeSource = new ClaudeLooseSource({
      listSessions: async () => [
        { sessionId: "cc-1", summary: "Fix OAuth", cwd: dirs.projectDir, gitBranch: "main", lastModified: 3000, createdAt: 1000 },
      ],
      getSessionInfo: async (id) => (id === "cc-1" ? { sessionId: "cc-1", summary: "Fix OAuth", cwd: dirs.projectDir, gitBranch: "main", lastModified: 3000 } : undefined),
      getSessionMessages: async (id) =>
        id === "cc-1"
          ? [{ type: "user", uuid: "u1", session_id: "cc-1", parent_tool_use_id: null, parent_agent_id: null, message: { role: "user", content: "Hello Claude" } }]
          : [],
    });
    const opencodeSource = new OpencodeLooseSource({
      recentDirs: () => [dirs.projectDir],
      cli: async (args) =>
        args[1] === "list"
          ? JSON.stringify([{ id: "oc-1", title: "SQLite tune", directory: dirs.projectDir, updated: 2000 }])
          : JSON.stringify({ messages: [{ info: { role: "user" }, parts: [{ type: "text", text: "Hello opencode" }] }] }),
    });
    const agyDb = join(dirs.home, "agy.db");
    const db = new Database(agyDb, { create: true });
    db.run("CREATE TABLE conversation_summaries (conversation_id TEXT PRIMARY KEY, title TEXT, preview TEXT, step_count INTEGER, last_modified_time INTEGER, workspace_uris TEXT, not_fully_idle INTEGER)");
    db.run("INSERT INTO conversation_summaries VALUES ('agy-1', '', 'Check Android RAM', 5, 4000, ?, 1)", [dirs.projectDir]);
    db.close();
    const agySource = new AgyLooseSource(agyDb);

    current = await startTestHub({
      reuse: { dbPath: ":memory:", dirs },
      runtime: claudeRt,
      extraRuntimes: { opencode: opencodeRt, agy: agyRt },
      looseSources: { claude: claudeSource, opencode: opencodeSource, agy: agySource },
    });
    const { client } = current;

    // personas.list no expone loose-*
    const personas = (await client.request("personas.list", {})) as ClientResponse<"personas.list">;
    expect(personas.some((p) => p.id.startsWith("loose-"))).toBe(false);

    // loose.list mezcla los 3 runtimes ordenados por updatedAt DESC y permite filtrar
    const all = (await client.request("loose.list", {})) as LooseSession[];
    expect(all.map((s) => `${s.runtime}:${s.id}`)).toEqual(["agy:agy-1", "claude:cc-1", "opencode:oc-1"]);
    const onlyClaude = (await client.request("loose.list", { runtime: "claude" })) as LooseSession[];
    expect(onlyClaude.map((s) => s.id)).toEqual(["cc-1"]);
    expect(((await client.request("loose.list", { limit: 2 })) as LooseSession[]).length).toBe(2);

    // loose.history: completo para claude, partial para agy
    const claudeHist = (await client.request("loose.history", { runtime: "claude", id: "cc-1" })) as LooseHistory;
    expect(claudeHist).toEqual({ messages: [{ role: "user", text: "Hello Claude" }] });
    const agyHist = (await client.request("loose.history", { runtime: "agy", id: "agy-1" })) as LooseHistory;
    expect(agyHist).toEqual({ messages: [{ role: "user", text: "Check Android RAM", at: 4000 }], partial: true });

    // loose.continue fork con agy da el error claro exigido
    const forkAgyErr = await rejectionOf(client.request("loose.continue", { runtime: "agy", id: "agy-1", mode: "fork" }));
    expect(forkAgyErr).toMatchObject({ code: "invalid", message: "Antigravity can't copy a conversation: use mode here." });

    // loose.continue fork con Claude: registra resumeId/fork en el runtime y guarda el id de copia
    const forkedClaude = (await client.request("loose.continue", { runtime: "claude", id: "cc-1", mode: "fork", text: "Continue from here" })) as SessionSummary;
    expect(forkedClaude).toMatchObject({
      personaId: "loose-claude",
      kind: "loose",
      runtime: "claude",
      title: "Copy of Fix OAuth",
      projectDir: dirs.projectDir,
    });
    expect(claudeRt.last.spec.resumeId).toBe("cc-1");
    expect(claudeRt.last.spec.fork).toBe(true);
    expect(claudeRt.last.spec.systemPromptAppend).toBe("");
    expect(claudeRt.last.sent).toEqual([{ text: "Continue from here", mode: "steer" }]);

    // loose.continue fork con opencode
    const forkedOc = (await client.request("loose.continue", { runtime: "opencode", id: "oc-1", mode: "fork", text: "Keep tuning" })) as SessionSummary;
    expect(forkedOc).toMatchObject({ personaId: "loose-opencode", kind: "loose", runtime: "opencode", title: "Copy of SQLite tune" });
    expect(opencodeRt.last.spec.resumeId).toBe("oc-1");
    expect(opencodeRt.last.spec.fork).toBe(true);

    // loose.continue here con agy: guarda el título y el runtimeSessionId original
    const hereAgy = (await client.request("loose.continue", { runtime: "agy", id: "agy-1", mode: "here" })) as SessionSummary;
    expect(hereAgy).toMatchObject({ personaId: "loose-agy", kind: "loose", runtime: "agy", title: "Check Android RAM" });
    expect(agyRt.last.spec.resumeId).toBe("agy-1");
    expect(agyRt.last.spec.fork).toBeUndefined();

    // Reanudar la sesión de agy tras detenerla vuelve a usar el id original ("agy-1")
    await client.request("session.stop", { sessionId: hereAgy.id });
    await client.request("session.send", { sessionId: hereAgy.id, text: "Check again", mode: "steer" });
    expect(agyRt.last.spec.resumeId).toBe("agy-1");

    // Reanudar la copia de Claude tras detenerla usa el id de la copia ("runtime-1"), NO "cc-1"
    await client.request("session.stop", { sessionId: forkedClaude.id });
    await client.request("session.send", { sessionId: forkedClaude.id, text: "Next turn", mode: "steer" });
    expect(claudeRt.last.spec.resumeId).toBe("runtime-1");
    expect(claudeRt.last.spec.fork).toBeUndefined();

    // Nueva sesión normal y sesiones sueltas llevan kind y runtime en sessions.list
    const normal = (await client.request("session.start", { personaId: "kai", projectDir: dirs.projectDir })) as SessionSummary;
    expect(normal).toMatchObject({ kind: "persona", runtime: "claude" });
    const allSessions = (await client.request("sessions.list", {})) as SessionSummary[];
    expect(allSessions.find((s) => s.id === normal.id)).toMatchObject({ kind: "persona", runtime: "claude" });
    expect(allSessions.find((s) => s.id === forkedClaude.id)).toMatchObject({ kind: "loose", runtime: "claude" });
  });

  test("LooseSessionService: devuelve unavailable si el runtime no está instalado y not_found si la sesión no existe", async () => {
    const svc = new LooseSessionService({
      sources: {},
      sessions: { start: () => { throw new Error("should not start"); } },
    });
    expect(await svc.list()).toEqual([]);
    expect(await rejectionOf(svc.history({ runtime: "opencode", id: "x" }))).toMatchObject({ code: "unavailable" });
    expect(await rejectionOf(svc.continue({ runtime: "opencode", id: "x", mode: "fork" }))).toMatchObject({ code: "unavailable" });

    const emptyClaude = new ClaudeLooseSource({ listSessions: async () => [], getSessionInfo: async () => undefined, getSessionMessages: async () => [] });
    const svc2 = new LooseSessionService({
      sources: { claude: emptyClaude },
      sessions: { start: () => { throw new Error("should not start"); } },
    });
    expect(await rejectionOf(svc2.continue({ runtime: "claude", id: "missing", mode: "fork" }))).toMatchObject({ code: "not_found" });
  });

  test("loose.list no muestra los turnos auxiliares de Potion (carpetas potion-aux-*)", async () => {
    const at = (id: string, dir: string, t: number) => ({ runtime: "agy" as const, id, title: id, projectDir: dir, updatedAt: t, canFork: false });
    const source = { runtime: "agy" as const, canFork: false, list: async () => [at("real", "/home/ana/shop", 2), at("aux", "/tmp/potion-aux-AbC123", 3)], history: async () => null, searched: async () => [] };
    const svc = new LooseSessionService({ sources: { agy: source }, sessions: { start: () => { throw new Error("no"); } } });
    expect((await svc.list()).map((s) => s.id)).toEqual(["real"]);
  });

  test("loose.runtimes: solo los instalados, con nombre, si copian y dónde miran", async () => {
    const claude = new ClaudeLooseSource({ listSessions: async () => [], getSessionMessages: async () => [] });
    const agy = new AgyLooseSource("/tmp/no-such-agy.db");
    const svc = new LooseSessionService({ sources: { claude, agy }, sessions: { start: () => { throw new Error("no"); } } });
    const infos = await svc.runtimes();
    expect(infos.map((i) => [i.runtime, i.name, i.canFork])).toEqual([
      ["claude", "Claude Code", true],
      ["agy", "Antigravity", false],
    ]);
    expect(infos[0]!.searched[0]).toEndWith("/projects");
    expect(infos[1]!.searched).toEqual(["/tmp/no-such-agy.db"]);
    expect(await new LooseSessionService({ sources: {}, sessions: { start: () => { throw new Error("no"); } } }).runtimes()).toEqual([]);
  });

  test("SessionService.start rechaza resumeId y fork en personas normales", async () => {
    current = await startTestHub();
    expect(() =>
      current!.hub.sessions.start({ personaId: "kai", projectDir: current!.projectDir, resumeId: "x", fork: true }),
    ).toThrow("resumeId and fork are only supported for loose sessions.");
  });
});

describe("carpetas donde buscar sesiones de opencode", () => {
  test("incluye las de Claude Code y agy, sin repetir, las más recientes primero y con tope", async () => {
    const { opencodeCandidateDirs, OPENCODE_MAX_DIRS } = await import("../src/loose/default-sources.ts");
    const root = mkdtempSync(join(tmpdir(), "oc-dirs-"));
    const dirs = Array.from({ length: OPENCODE_MAX_DIRS + 5 }, (_, i) => {
      const d = join(root, `p${i}`);
      mkdirSync(d);
      return d;
    });
    const claude = { list: async () => dirs.slice(1).map((d, i) => ({ projectDir: d, updatedAt: 1000 - i }) as never) };
    const agy = { list: async () => [{ projectDir: dirs[2], updatedAt: 5000 } as never, { projectDir: join(root, "no-existe"), updatedAt: 9000 } as never] };
    const out = await opencodeCandidateDirs([dirs[0]], [claude, agy]);
    expect(out[0]).toBe(dirs[0]); // las del hub primero
    expect(out[1]).toBe(dirs[2]); // luego la más reciente de los otros runtimes
    expect(out).not.toContain(join(root, "no-existe"));
    expect(new Set(out).size).toBe(out.length);
    expect(out.length).toBe(OPENCODE_MAX_DIRS);
  });
});

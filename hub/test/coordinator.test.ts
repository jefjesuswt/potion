import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RoleRepository } from "../src/roles/role-repository.ts";
import type { HubTool } from "../src/runtime/agent-runtime.ts";
import type { FakeSession } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";
import { rejectionOf } from "./fakes/rejection.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

function writePersona(personasDir: string, id: string, role: string) {
  mkdirSync(join(personasDir, id), { recursive: true });
  writeFileSync(join(personasDir, id, "persona.yaml"), `id: ${id}\nname: ${id[0]!.toUpperCase()}${id.slice(1)}\nrole: ${role}\nmodel: haiku\n`);
}

/** Hub con Ada (coordinadora), Kai (worker, ya en los ejemplos) y Vera (verificadora). */
async function team() {
  current = await startTestHub({ maxConcurrentSessions: 4 });
  writePersona(current.personasDir, "ada", "coordinador");
  writePersona(current.personasDir, "vera", "verificador");
  return current;
}

/** Lo que haría el agente: llamar a una de sus herramientas del hub. */
async function call(session: FakeSession, name: string, args: Record<string, unknown> = {}) {
  const t = session.spec.hubTools?.find((h: HubTool) => h.name === name);
  if (!t) throw new Error(`la sesión no tiene la herramienta ${name}`);
  const r = await t.run(args);
  return { ...r, json: r.isError ? null : JSON.parse(r.text) };
}

function gitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "potion-repo-"));
  const git = (...args: string[]) => Bun.spawnSync(["git", "-C", dir, ...args], { stdout: "ignore", stderr: "ignore" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.invalid");
  git("config", "user.name", "Test");
  writeFileSync(join(dir, "README.md"), "hola\n");
  git("add", ".");
  git("commit", "-q", "-m", "inicio");
  return dir;
}

describe("memoria, USER.md y personas desde el coordinador", () => {
  test("memory_write respeta el tope de 2200 y la memoria entra entera en el prompt", async () => {
    const t = await team();
    await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir });
    const kai = t.runtime.last;
    expect(await call(kai, "memory_write", { content: "- usa el TextField de shared" })).toMatchObject({ json: { ok: true, max: 2200 } });
    const tooLong = await call(kai, "memory_write", { content: "x".repeat(2201) });
    expect(tooLong.isError).toBe(true);
    expect(tooLong.text).toStartWith("memory_full:");
    expect(tooLong.text).toContain("2200");
    await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir });
    expect(t.runtime.last.spec.systemPromptAppend).toContain("MEMORY.md: 28/2200 caracteres)");
    expect(t.runtime.last.spec.systemPromptAppend).toContain("\n- usa el TextField de shared");
  });

  test("USER.md lo comparten todos, tiene tope de 1375 y se edita desde la app o con user_profile_write", async () => {
    const t = await team();
    await t.client.request("user.save", { text: "Se llama Jeff. Prefiere respuestas cortas." });
    expect(await t.client.request("user.get", {})).toEqual({ text: "Se llama Jeff. Prefiere respuestas cortas." });
    expect(await rejectionOf(t.client.request("user.save", { text: "x".repeat(1376) }))).toMatchObject({ code: "invalid_payload" });
    await t.client.request("session.start", { personaId: "vera", projectDir: t.projectDir });
    expect(await call(t.runtime.last, "user_profile_write", { content: "Se llama Jeff. Trabaja de noche." })).toMatchObject({ json: { ok: true } });
    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    expect(t.runtime.last.spec.systemPromptAppend).toContain("Se llama Jeff. Trabaja de noche.");
  });

  test("el coordinador crea una persona y edita la suya propia (sin tocar sus permisos)", async () => {
    const t = await team();
    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last;
    const nueva = { id: "lia", name: "Lía", role: "worker", model: "haiku", soul: "Curiosa.", memory: "" };
    expect(await call(ada, "persona_save", { profile: nueva, create: true })).toMatchObject({ json: { id: "lia" } });
    const yo = (await call(ada, "persona_get", { personaId: "ada" })).json;
    // Sus herramientas no las cambia ella (docs/features/permisos-persona.md); su personalidad sí.
    expect((await call(ada, "persona_save", { profile: { ...yo, soul: "Breve y directa.", tools: { allow: ["Read"], deny: [] } } })).json).toMatchObject({ saved: false });
    await call(ada, "persona_save", { profile: { ...yo, soul: "Breve y directa." } });
    expect(await t.client.request("persona.get", { personaId: "ada" })).toMatchObject({ soul: "Breve y directa.", tools: { allow: [] } });
  });
});

describe("roles", () => {
  test("cada rol recibe solo sus herramientas, su contrato y sus prohibiciones", async () => {
    const t = await team();
    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last.spec;
    expect(ada.hubTools!.map((h) => h.name)).toContain("session_start");
    expect(ada.hubTools!.map((h) => h.name)).toContain("card_archive");
    expect(ada.extraDeniedTools).toEqual(["Edit", "Write", "NotebookEdit"]);
    expect(ada.systemPromptAppend).toContain("No escribes código");

    await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir });
    const kai = t.runtime.last.spec;
    expect(kai.hubTools!.map((h) => h.name).sort()).toEqual(["artifact_publish", "board_get", "card_comment", "card_move", "clarify", "evidence_attach", "harness_run", "memory_write", "progress", "step", "user_profile_write", "web_search"]);
    expect(kai.systemPromptAppend).toContain("Nunca das tu propio trabajo por verificado");
    // El rol trae `browser`: chrome-devtools-mcp apuntando al Chromium del proyecto (0042).
    expect(kai.mcpServers?.browser?.args).toEqual(expect.arrayContaining(["--browserUrl", "http://127.0.0.1:9999"]));
    expect(kai.systemPromptAppend).toContain("Navegador compartido");
    expect(ada.mcpServers?.browser).toBeDefined();
  });

  test("un override en ~/.potion/roles gana al rol del repo; un rol inválido o desconocido no da herramientas", () => {
    const home = mkdtempSync(join(tmpdir(), "potion-roles-"));
    writeFileSync(join(home, "worker.yaml"), "id: worker\nname: Worker propio\ncontract: solo tests\nhubTools: [board_get]\n");
    writeFileSync(join(home, "roto.yaml"), "id: [esto no");
    const warnings: string[] = [];
    const repo = new RoleRepository([home, join(import.meta.dir, "../../roles")], (m) => warnings.push(m));
    expect(repo.get("worker")).toMatchObject({ name: "Worker propio", hubTools: ["board_get"] });
    expect(repo.get("coordinador").hubTools).toContain("session_start");
    expect(repo.get("roto")).toMatchObject({ hubTools: [], contract: "" });
    expect(warnings.length).toBe(1);
    expect(repo.get("../etc").hubTools).toEqual([]);
  });
});

describe("coordinador", () => {
  test("lanza un worker como hija suya, con el brief como primer mensaje", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const ada = t.runtime.last;
    const r = await call(ada, "session_start", { personaId: "kai", brief: "Implementa docs/features/login.md" });
    expect(r.isError).toBeUndefined();
    const child = t.hub.queries.list().find((s) => s.id === r.json.sessionId)!;
    expect(child.parentSessionId).toBe(coord.id);
    expect(t.runtime.last.sent).toEqual([{ text: "Implementa docs/features/login.md", mode: "steer" }]);
    expect((await call(ada, "sessions_list")).json.map((s: { id: string }) => s.id)).toEqual([child.id]);
  });

  test("con worktree: true el worker trabaja en su propia copia git; sin repo git da un error claro", async () => {
    const t = await team();
    const repo = gitRepo();
    await t.client.request("session.start", { personaId: "ada", projectDir: repo });
    const ada = t.runtime.last;
    const r = await call(ada, "session_start", { personaId: "kai", brief: "x", worktree: true });
    expect(r.json.projectDir.startsWith(join(t.home, "worktrees"))).toBe(true);
    expect(existsSync(join(r.json.projectDir, "README.md"))).toBe(true);
    expect(r.json.branch).toMatch(/^potion\//);
    expect(t.runtime.last.spec.projectDir).toBe(r.json.projectDir);

    const noGit = await call(ada, "session_start", { personaId: "kai", brief: "x", worktree: true, projectDir: t.projectDir });
    expect(noGit).toMatchObject({ isError: true });
    expect(noGit.text).toContain("Not a git repository");
  });

  test("le cambia la tarea a un worker (steer, queue, interrupt); no puede tocar sesiones que no lanzó", async () => {
    const t = await team();
    const mine = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last;
    const child = (await call(ada, "session_start", { personaId: "kai", brief: "haz Y" })).json.sessionId;
    const worker = t.runtime.last;

    await call(ada, "session_send", { sessionId: child, text: "mejor haz Z", mode: "steer" });
    await call(ada, "session_send", { sessionId: child, text: "y luego W", mode: "queue" });
    await call(ada, "session_send", { sessionId: child, text: "para y haz V", mode: "interrupt" });
    expect(worker.sent.map((m) => `${m.mode}:${m.text}`)).toEqual(["steer:haz Y", "steer:mejor haz Z", "queue:y luego W", "steer:para y haz V"]);
    expect(worker.interrupted).toBe(1);

    for (const tool of ["session_send", "session_stop", "session_status"]) {
      const r = await call(ada, tool, { sessionId: mine.id, text: "x" });
      expect({ tool, isError: r.isError, code: r.text.split(":")[0] }).toEqual({ tool, isError: true, code: "forbidden" });
    }
  });

  test("recibe un aviso corto cuando un hijo termina un turno; si el coordinador está detenido, no se le reanuda", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const ada = t.runtime.last;
    const child = (await call(ada, "session_start", { personaId: "kai", brief: "x", title: "Login" })).json.sessionId;
    const worker = t.runtime.last;

    worker.reply("Hecho. Tests en verde. Falta nada.");
    await Bun.sleep(5); // el aviso es diferido
    expect(ada.sent.at(-1)).toEqual({ mode: "queue", text: `[potion] «Login» (${child}) finished a turn: success.\nHecho. Tests en verde. Falta nada.` });
    // En el historial, el aviso es de Potion y el encargo al worker es de Ada, no tuyo.
    type Msg = { event: { kind: string; from?: unknown } };
    const fromOf = async (id: string) => ((await t.client.request("session.history", { sessionId: id })) as Msg[]).filter((e) => e.event.kind === "user_message").map((e) => e.event.from);
    expect(await fromOf(coord.id)).toEqual([{ kind: "potion", topic: "child_turn" }]);
    expect(await fromOf(child)).toEqual([{ kind: "agent", sessionId: coord.id, personaId: "ada" }]);

    await t.client.request("session.stop", { sessionId: coord.id });
    const before = t.runtime.sessions.length;
    worker.reply("otra cosa");
    await Bun.sleep(5);
    expect(t.runtime.sessions.length).toBe(before);
  });
});

describe("guardrail: nada llega a verificado sin un PASS ajeno", () => {
  test("el worker no puede verificar su propio trabajo; la verificadora da el PASS; sin harness verifica una persona; el coordinador no puede marcar hecho", async () => {
    const t = await team();
    await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir });
    const ada = t.runtime.last;
    const card = (await call(ada, "card_create", { title: "Login" })).json;
    const kaiId = (await call(ada, "session_start", { personaId: "kai", brief: `Tarjeta ${card.id}` })).json.sessionId;
    const kai = t.runtime.last;
    await call(ada, "card_assign", { cardId: card.id, ownerSessionId: kaiId });
    for (const to of ["ready", "in_progress"]) await call(ada, "card_move", { cardId: card.id, to });

    writeFileSync(join(t.projectDir, "test-output.txt"), "ok");
    await call(kai, "evidence_attach", { cardId: card.id, path: "test-output.txt", kind: "test" });
    expect((await call(kai, "card_move", { cardId: card.id, to: "review" })).json.status).toBe("review");
    expect(kai.spec.hubTools!.some((h) => h.name === "verdict_submit")).toBe(false);
    const selfVerify = await call(kai, "card_move", { cardId: card.id, to: "verified" });
    expect(selfVerify).toMatchObject({ isError: true });
    expect(selfVerify.text).toStartWith("needs_pass");

    await t.client.request("session.start", { personaId: "vera", projectDir: t.projectDir });
    const vera = t.runtime.last;
    const board = (await t.client.request("board.get", {})) as { evidence: { id: string }[] }[];
    const pass = await call(vera, "verdict_submit", { cardId: card.id, verdict: "PASS", reason: "reproducido", evidenceIds: [board[0]!.evidence[0]!.id] });
    expect(pass.json.status).toBe("review"); // sin harness nada ejecutó el código: el PASS queda, verifica una persona
    expect(await call(vera, "card_move", { cardId: card.id, to: "verified" })).toMatchObject({ isError: true });
    expect(((await t.client.request("card.move", { cardId: card.id, to: "verified" })) as { status: string }).status).toBe("verified");

    const done = await call(ada, "card_move", { cardId: card.id, to: "done" });
    expect(done.text).toStartWith("needs_human");
  });

  test("el actor sale de la sesión: el PASS de un owner que lo intente igual no verifica", async () => {
    const t = await team();
    const vera = (await t.client.request("session.start", { personaId: "vera", projectDir: t.projectDir })) as { id: string };
    const veraRt = t.runtime.last;
    const card = (await t.client.request("card.create", { projectDir: t.projectDir, title: "Bug" })) as { id: string };
    await t.client.request("card.assign", { cardId: card.id, ownerSessionId: vera.id });
    for (const to of ["ready", "in_progress", "review"] as const) await t.client.request("card.move", { cardId: card.id, to });
    writeFileSync(join(t.projectDir, "shot.png"), "png");
    const ev = (await call(veraRt, "evidence_attach", { cardId: card.id, path: "shot.png", kind: "screenshot" })).json;
    const board = (await t.client.request("board.get", {})) as { evidence: { id: string }[] }[];
    const r = await call(veraRt, "verdict_submit", { cardId: card.id, verdict: "PASS", reason: "yo mismo", evidenceIds: [board[0]!.evidence[0]!.id] });
    expect(ev.status).toBe("review");
    expect(r.json.status).toBe("review"); // el PASS queda registrado, pero no verifica: lo dio la owner
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MIGRATIONS, openDatabase } from "../src/store/database.ts";
import { SessionRepository } from "../src/store/session-repository.ts";
import type { Card, SessionSummary } from "../src/protocol/index.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

describe("quién abrió la sesión (startedBy)", () => {
  test("la que abres tú es «you»; la revisión que pide el tablero es «review», y la lista lo conserva", async () => {
    const opencode = new FakeRuntime({ capabilities: { hubTools: false, steer: false } });
    current = await startTestHub({ extraRuntimes: { opencode } });
    const { client, projectDir } = current;
    const mine = (await client.request("session.start", { personaId: "kai", projectDir })) as SessionSummary;
    expect(mine.startedBy).toBe("you");
    const c = (await client.request("card.create", { projectDir, title: "Algo", body: "" })) as Card;
    for (const to of ["ready", "in_progress", "review"] as const) await client.request("card.move", { cardId: c.id, to });
    writeFileSync(join(projectDir, "a.log"), "ok");
    await client.request("evidence.attach", { cardId: c.id, path: "a.log", kind: "log" });
    const review = (await client.request("card.review", { cardId: c.id, personaId: "rex" })) as SessionSummary;
    expect(review.startedBy).toBe("review");
    const list = (await client.request("sessions.list", {})) as SessionSummary[];
    expect(Object.fromEntries(list.map((s) => [s.id, s.startedBy]))).toEqual({ [mine.id]: "you", [review.id]: "review" });
    // El encargo de la revisión es un mensaje de Potion; lo que escribes tú no lleva `from`.
    await client.request("session.send", { sessionId: mine.id, text: "hola", mode: "steer" });
    type Msg = { event: { kind: string; from?: unknown } };
    const firstFrom = async (id: string) => ((await client.request("session.history", { sessionId: id })) as Msg[]).find((e) => e.event.kind === "user_message")?.event;
    expect((await firstFrom(review.id))?.from).toEqual({ kind: "potion", topic: "review" });
    expect(await firstFrom(mine.id)).not.toHaveProperty("from");
  });

  test("la migración lo deduce en las sesiones antiguas: padre, título y rutinas", () => {
    const path = join(mkdtempSync(join(tmpdir(), "potion-starter-")), "hub.sqlite");
    const old = new Database(path, { create: true, strict: true });
    // Antes de la migración de `started_by` (la de stopReason va después y no cambia la deducción).
    for (const m of MIGRATIONS.slice(0, -2)) old.run(m);
    old.run(`PRAGMA user_version = ${MIGRATIONS.length - 2}`);
    const row = (id: string, title: string, parent: string | null) =>
      old.query("INSERT INTO sessions (id, persona_id, project_dir, title, state, created_at, updated_at, parent_session_id) VALUES (?, 'kai', '/p', ?, 'stopped', 1, 1, ?)").run(id, title, parent);
    row("mine", "Kai · hola", null);
    row("child", "Kai · tarea", "mine");
    row("rev", "Review: Login", null);
    row("arena", "Arena: Login", null);
    row("deb", "Debate: ¿SQLite?", null);
    row("rut", "Resumen diario", null);
    old.query("INSERT INTO routine_runs (id, routine_id, started_at, data) VALUES ('r1', 'x', 1, ?)").run(JSON.stringify({ sessionId: "rut" }));
    old.close();

    const repo = new SessionRepository(openDatabase(path));
    const by = Object.fromEntries(repo.list().map((s) => [s.id, s.startedBy]));
    expect(by).toEqual({ mine: "you", child: "agent", rev: "review", arena: "arena", deb: "debate", rut: "routine" });
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { harnessFile, type Harness } from "../src/gates/harness.ts";
import type { Card } from "../src/protocol/index.ts";
import { runCommand } from "../src/shared/run-command.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const harness = (...names: string[]): Harness => ({ gates: names.map((name) => ({ name, run: `echo ${name}`, timeoutSec: 60, on: ["review" as const] })) });

/** Repo git con un commit: la huella de gates funciona y el verde es del estado actual. */
function gitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "potion-reviewauto-"));
  const git = (...args: string[]) => runCommand(["git", "-c", "user.email=t@t", "-c", "user.name=t", ...args], dir);
  git("init", "-q");
  writeFileSync(join(dir, "a.txt"), "uno\n");
  git("add", ".");
  git("commit", "-qm", "init");
  return dir;
}

/** Revisora con runtime claude (rex es opencode y el FakeRuntime solo habla claude). */
function mkReviewer(t: TestHub, role = "revisor"): void {
  mkdirSync(join(t.personasDir, "rev"), { recursive: true });
  writeFileSync(join(t.personasDir, "rev", "persona.yaml"), `id: rev\nname: Ada\nrole: ${role}\nmodel: haiku\n`);
}

async function workerCard(t: TestHub, projectDir: string, workerId: string, title = "Hace X"): Promise<string> {
  const card = (await t.client.request("card.create", { projectDir, title, body: "" })) as Card;
  await t.client.request("card.assign", { cardId: card.id, ownerSessionId: workerId });
  for (const to of ["ready", "in_progress"] as const) await t.client.request("card.move", { cardId: card.id, to });
  return card.id;
}

describe("tarjeta a review con gates en verde (ac203f2d)", () => {
  test("punto 1: el coordinador recibe el aviso «en review con gates passed»", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6 });
    const t = current;
    const projectDir = gitRepo();
    harnessFile.save(projectDir, harness("build"));
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const msgs = t.runtime.sessions[0]!.sent.slice(base).map((s) => s.text);
    expect(msgs.some((m) => m.includes(cardId) && m.includes("review") && m.includes("gates passed"))).toBe(true);
  });

  test("punto 1b: el aviso dice con quién arrancó la automática (no pide dos)", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6 });
    const t = current;
    mkReviewer(t);
    const projectDir = gitRepo();
    harnessFile.save(projectDir, harness("build"));
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const msgs = t.runtime.sessions[0]!.sent.slice(base).map((s) => s.text);
    // Un solo aviso y dice que la automática ya arrancó con el revisor.
    const hits = msgs.filter((m) => m.includes(cardId) && m.includes("review"));
    expect(hits.length).toBe(1);
    expect(hits[0]).toContain("Auto-review started with rev");
  });

  test("punto 1c: sin revisor, el aviso dice que hay que pedirla a mano", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6 });
    const t = current;
    const projectDir = gitRepo();
    // Solo el autor como candidato: se salta y no queda nadie.
    harnessFile.save(projectDir, { ...harness("build"), reviewers: ["kai"] });
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const msgs = t.runtime.sessions[0]!.sent.slice(base).map((s) => s.text);
    const hits = msgs.filter((m) => m.includes(cardId) && m.includes("review"));
    expect(hits.length).toBe(1);
    expect(hits[0]).toContain("No default reviewer");
    expect(t.hub.queries.list().filter((s) => s.startedBy === "review").length).toBe(0);
  });

  test("punto 2: revisión automática con revisor por defecto que no es el autor", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6 });
    const t = current;
    mkReviewer(t);
    const projectDir = gitRepo();
    harnessFile.save(projectDir, harness("build"));
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    // El autor trabaja con kai (worker); la revisora por defecto es rev (rol revisor).
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const reviews = t.hub.queries.list().filter((s) => s.startedBy === "review");
    expect(reviews.length).toBeGreaterThanOrEqual(1);
    const review = reviews.at(-1)!;
    // No es el autor: la sesión revisora no es de kai-autor ni la owner de la tarjeta.
    expect(review.personaId).toBe("rev");
    expect(t.hub.board.get(cardId).ownerSessionId).toBe(workerId);
    // Firmada por el coordinador (como un card_review suyo), no por el hub como humano.
    expect(review.parentSessionId).toBe(coord.id);
  });

  test("punto 2c: el rol vale también como nombre propio («Verificador»)", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6 });
    const t = current;
    mkReviewer(t, "Verificador");
    const projectDir = gitRepo();
    harnessFile.save(projectDir, harness("build"));
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir })) as { id: string };
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const reviews = t.hub.queries.list().filter((s) => s.startedBy === "review");
    expect(reviews.length).toBeGreaterThanOrEqual(1);
    expect(reviews.at(-1)!.personaId).toBe("rev");
  });

  test("punto 2b: `reviewers` del harness manda, saltando al autor; sin hueco, encola", async () => {
    current = await startTestHub({ maxConcurrentSessions: 6, runtimeLimits: { claude: 2 } });
    const t = current;
    mkReviewer(t);
    const projectDir = gitRepo();
    // El primero es el autor (kai): se salta; vale el segundo (rev). Con los 2
    // huecos de claude ocupados (coord + worker), la revisión queda encolada.
    harnessFile.save(projectDir, { ...harness("build"), reviewers: ["kai", "rev"] });
    const coord = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "coordina" })) as { id: string };
    const workerId = t.hub.sessions.start(
      { personaId: "kai", projectDir, title: "Worker tarea", text: "haz X" },
      { kind: "session", sessionId: coord.id, personaId: "kai" },
    ).id;
    const cardId = await workerCard(t, projectDir, workerId);
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId, to: "review" });
    await t.client.waitFor("board.changed", (x) => x.id === cardId && x.status === "review");
    await Bun.sleep(50);
    const reviews = t.hub.queries.list().filter((s) => s.startedBy === "review");
    expect(reviews.length).toBeGreaterThanOrEqual(1);
    expect(reviews.at(-1)!.personaId).toBe("rev");
    expect(reviews.at(-1)!.state).toBe("queued");
    // El aviso al coordinador dice que quedó encolada.
    const msgs = t.runtime.sessions[0]!.sent.slice(base).map((s) => s.text);
    const hits = msgs.filter((m) => m.includes(cardId) && m.includes("review"));
    expect(hits.length).toBe(1);
    expect(hits[0]).toContain("queued");
  });
});

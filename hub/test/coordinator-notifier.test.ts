import { afterEach, describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { startTestHub } from "./fakes/fixtures.ts";
import type { FakeSession } from "./fakes/fake-runtime.ts";
import type { Card } from "../src/protocol/index.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

async function team() {
  current = await startTestHub({ maxConcurrentSessions: 6 });
  const personasDir = current.personasDir;
  const { mkdirSync, writeFileSync } = await import("node:fs");
  for (const [id, name, role] of [["ada", "Ada", "coordinador"], ["vera", "Vera", "verificador"]] as const) {
    mkdirSync(join(personasDir, id), { recursive: true });
    writeFileSync(join(personasDir, id, "persona.yaml"), `id: ${id}\nname: ${name}\nrole: ${role}\nmodel: haiku\n`);
  }
  return current;
}

async function launchWorker(t: TestHub, coordId: string): Promise<{ workerId: string; rt: FakeSession }> {
  const s = t.hub.sessions.start(
    { personaId: "kai", projectDir: t.projectDir, title: "Kai tarea" },
    { kind: "session", sessionId: coordId, personaId: "ada" },
  );
  const rt = t.runtime.sessions.at(-1)!;
  return { workerId: s.id, rt };
}

describe("coordinator notifier: silencio de revisión y avisos de tarjeta", () => {
  test("sesiones review/arena/debate/routine que terminan turno no avisan al coordinador", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const before = t.runtime.last.sent.length;
    for (const startedBy of ["review", "arena", "debate", "routine"] as const) {
      t.hub.sessions.start(
        { personaId: "kai", projectDir: t.projectDir, title: `${startedBy} tarea`, startedBy },
        { kind: "session", sessionId: coord.id, personaId: "ada" },
      );
      t.runtime.last.reply("avance de revisión");
      await Bun.sleep(10);
    }
    expect(t.runtime.sessions[0]!.sent.length).toBe(before);
  });

  test("worker (agent/you) que termina turno sí avisa", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const { rt } = await launchWorker(t, coord.id);
    expect(rt.spec).toBeDefined();
    // el worker es startedBy=agent (lo lanzó el coordinador)
    rt.reply("hecho");
    await Bun.sleep(10);
    const adaRt = t.runtime.sessions[0]!;
    expect(adaRt.sent.at(-1)!.text).toContain("finished a turn");
  });

  test("tarjeta a verified o blocked avisa 1 vez al coordinador", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const { workerId } = await launchWorker(t, coord.id);
    const card = (await t.client.request("card.create", { projectDir: t.projectDir, title: "Login", body: "" })) as Card;
    await t.client.request("card.assign", { cardId: card.id, ownerSessionId: workerId });
    for (const to of ["ready", "in_progress", "review"] as const) await t.client.request("card.move", { cardId: card.id, to });
    writeFileSync(join(t.projectDir, "a.log"), "ok");
    await t.client.request("evidence.attach", { cardId: card.id, path: "a.log", kind: "log" });
    // PASS de verificadora distinta del owner
    const vera = (await t.client.request("session.start", { personaId: "vera", projectDir: t.projectDir })) as { id: string };
    await t.client.request("verdict.submit", {
      cardId: card.id,
      verdict: "PASS",
      reason: "se ve bien",
      evidenceIds: [(t.hub.board.get(card.id).evidence[0]!.id)],
    });
    void vera;
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId: card.id, to: "verified" });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toContain("verified");

    const card2 = (await t.client.request("card.create", { projectDir: t.projectDir, title: "Otra", body: "" })) as Card;
    await t.client.request("card.assign", { cardId: card2.id, ownerSessionId: workerId });
    const base2 = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId: card2.id, to: "blocked", reason: "sin API" });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base2 + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toContain("blocked");
  });

  test("3 FAIL seguidos escalan 1 vez; 2 no; PASS reinicia", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const { workerId } = await launchWorker(t, coord.id);
    const failOnce = async (cardId: string) => {
      const ev = t.hub.board.get(cardId).evidence[0]!.id;
      await t.client.request("verdict.submit", { cardId, verdict: "FAIL", reason: "mal", evidenceIds: [ev] });
      await Bun.sleep(10);
    };
    const mk = async () => {
      const c = (await t.client.request("card.create", { projectDir: t.projectDir, title: "X", body: "" })) as Card;
      await t.client.request("card.assign", { cardId: c.id, ownerSessionId: workerId });
      for (const to of ["ready", "in_progress", "review"] as const) await t.client.request("card.move", { cardId: c.id, to });
      writeFileSync(join(t.projectDir, "e.log"), "ok");
      await t.client.request("evidence.attach", { cardId: c.id, path: "e.log", kind: "log" });
      return c.id;
    };
    // 2 FAIL no avisan
    const id1 = await mk();
    const base = t.runtime.sessions[0]!.sent.length;
    await failOnce(id1);
    await t.client.request("card.move", { cardId: id1, to: "review" });
    await failOnce(id1);
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base);

    // 3er FAIL sí avisa una vez
    await t.client.request("card.move", { cardId: id1, to: "review" });
    await failOnce(id1);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toMatch(/3 FAIL|escal/i);

    // PASS reinicia: otros 2 FAIL no avisan
    const id2 = await mk();
    const ev2 = t.hub.board.get(id2).evidence[0]!.id;
    await t.client.request("verdict.submit", { cardId: id2, verdict: "FAIL", reason: "mal1", evidenceIds: [ev2] });
    await t.client.request("card.move", { cardId: id2, to: "review" });
    await t.client.request("verdict.submit", { cardId: id2, verdict: "PASS", reason: "ok", evidenceIds: [ev2] });
    // volver a review para seguir fallando (human mueve a in_progress/review sin gates en test)
    await t.client.request("card.move", { cardId: id2, to: "in_progress" });
    await t.client.request("card.move", { cardId: id2, to: "review" });
    const base3 = t.runtime.sessions[0]!.sent.length;
    await t.client.request("verdict.submit", { cardId: id2, verdict: "FAIL", reason: "mal2", evidenceIds: [ev2] });
    await t.client.request("card.move", { cardId: id2, to: "review" });
    await t.client.request("verdict.submit", { cardId: id2, verdict: "FAIL", reason: "mal3", evidenceIds: [ev2] });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base3);
  });
});

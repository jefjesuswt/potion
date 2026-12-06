import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CoordinatorNotifier } from "../src/coordinator/coordinator-notifier.ts";
import type { PotionTopic } from "../src/protocol/index.ts";
import type { Card } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";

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
  for (const [id, name, role] of [["ada", "Ada", "coordinador"], ["vera", "Vera", "verificador"]] as const) {
    mkdirSync(join(personasDir, id), { recursive: true });
    writeFileSync(join(personasDir, id, "persona.yaml"), `id: ${id}\nname: ${name}\nrole: ${role}\nmodel: haiku\n`);
  }
  return current;
}

function launchWorker(t: TestHub, coordId: string, title: string): string {
  return t.hub.sessions.start(
    { personaId: "kai", projectDir: t.projectDir, title },
    { kind: "session", sessionId: coordId, personaId: "ada" },
  ).id;
}

/** Tarjeta en review con evidencia, lista para veredictos. */
async function cardForVerdicts(t: TestHub, ownerId: string): Promise<{ id: string; evidenceId: string }> {
  const card = (await t.client.request("card.create", { projectDir: t.projectDir, title: "X", body: "" })) as Card;
  await t.client.request("card.assign", { cardId: card.id, ownerSessionId: ownerId });
  for (const to of ["ready", "in_progress", "review"] as const) await t.client.request("card.move", { cardId: card.id, to });
  writeFileSync(join(t.projectDir, "e.log"), "ok");
  await t.client.request("evidence.attach", { cardId: card.id, path: "e.log", kind: "log" });
  return { id: card.id, evidenceId: t.hub.board.get(card.id).evidence[0]!.id };
}

async function fail(t: TestHub, cardId: string, evidenceId: string, reason: string) {
  await t.client.request("verdict.submit", { cardId, verdict: "FAIL", reason, evidenceIds: [evidenceId] });
  await Bun.sleep(10);
}

describe("coordinator notifier: silencio de revisión y avisos de tarjeta", () => {
  test("sesiones review/arena/debate/routine que terminan turno no avisan al coordinador", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const before = t.runtime.sessions[0]!.sent.length;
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
    launchWorker(t, coord.id, "Kai tarea");
    t.runtime.last.reply("hecho");
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toContain("finished a turn");
  });

  test("tarjeta a verified o blocked avisa 1 vez al coordinador", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const workerId = launchWorker(t, coord.id, "Kai tarea");
    const { id, evidenceId } = await cardForVerdicts(t, workerId);
    await t.client.request("session.start", { personaId: "vera", projectDir: t.projectDir });
    const base = t.runtime.sessions[0]!.sent.length;
    // Sin harness en el test, el PASS ya mueve la tarjeta a verified: la transición avisa 1 vez.
    await t.client.request("verdict.submit", { cardId: id, verdict: "PASS", reason: "se ve bien", evidenceIds: [evidenceId] });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toContain("verified");
    // El aviso llega como `verdict`, no como `child_turn` (no es un fin de turno).
    type Msg = { event: { kind: string; from?: unknown } };
    const fromOf = async (sid: string) => ((await t.client.request("session.history", { sessionId: sid })) as Msg[]).filter((e) => e.event.kind === "user_message").map((e) => e.event.from);
    expect(await fromOf(coord.id)).toContainEqual({ kind: "potion", topic: "verdict" });
    // Pedir verified otra vez (ya lo está) no reavisa.
    await t.client.request("card.move", { cardId: id, to: "verified" });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);

    const card2 = (await t.client.request("card.create", { projectDir: t.projectDir, title: "Otra", body: "" })) as Card;
    await t.client.request("card.assign", { cardId: card2.id, ownerSessionId: workerId });
    const base2 = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.move", { cardId: card2.id, to: "blocked", reason: "sin API" });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base2 + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toContain("blocked");
  });

  test("notifier recién arrancado con tarjeta ya en review: verified avisa 1 vez", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const workerId = launchWorker(t, coord.id, "Kai tarea");
    const { id, evidenceId } = await cardForVerdicts(t, workerId);
    // Simula un reinicio: un notifier nuevo que no vio la historia de la tarjeta.
    const calls: { text: string; topic: PotionTopic }[] = [];
    const fresh = new CoordinatorNotifier(
      t.hub.bus,
      { get: (sid: string) => t.hub.queries.list().find((s) => s.id === sid) ?? null },
      { isLive: () => true, notify: (_sid: string, text: string, topic: PotionTopic) => void calls.push({ text, topic }) },
    );
    const stop = fresh.start();
    try {
      await t.client.request("verdict.submit", { cardId: id, verdict: "PASS", reason: "se ve bien", evidenceIds: [evidenceId] });
      await Bun.sleep(10);
    } finally {
      stop();
    }
    expect(calls.length).toBe(1);
    expect(calls[0]!.text).toContain("verified");
    expect(calls[0]!.topic).toBe("verdict");
  });

  test("comentario, evidencia o reasignación en tarjeta blocked no reavisa", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const workerId = launchWorker(t, coord.id, "Kai tarea");
    const card = (await t.client.request("card.create", { projectDir: t.projectDir, title: "Atasco", body: "" })) as Card;
    await t.client.request("card.assign", { cardId: card.id, ownerSessionId: workerId });
    await t.client.request("card.move", { cardId: card.id, to: "blocked", reason: "sin API" });
    await Bun.sleep(10);
    const base = t.runtime.sessions[0]!.sent.length;
    await t.client.request("card.comment", { cardId: card.id, text: "sigo mirando" });
    writeFileSync(join(t.projectDir, "nota.log"), "nota");
    await t.client.request("evidence.attach", { cardId: card.id, path: "nota.log", kind: "log" });
    const other = launchWorker(t, coord.id, "Otro worker");
    await t.client.request("card.assign", { cardId: card.id, ownerSessionId: other });
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base);
  });

  test("3 FAIL seguidos escalan 1 vez; 2 no; PASS reinicia", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const workerId = launchWorker(t, coord.id, "Kai tarea");
    const { id, evidenceId } = await cardForVerdicts(t, workerId);
    const base = t.runtime.sessions[0]!.sent.length;
    await fail(t, id, evidenceId, "mal 1");
    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal 2");
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base);

    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal 3");
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toMatch(/3 FAIL/);

    const second = await cardForVerdicts(t, workerId);
    await fail(t, second.id, second.evidenceId, "mal 1");
    await t.client.request("card.move", { cardId: second.id, to: "review" });
    await t.client.request("verdict.submit", { cardId: second.id, verdict: "PASS", reason: "ok", evidenceIds: [second.evidenceId] });
    await t.client.request("card.move", { cardId: second.id, to: "in_progress" });
    await t.client.request("card.move", { cardId: second.id, to: "review" });
    const base3 = t.runtime.sessions[0]!.sent.length;
    await fail(t, second.id, second.evidenceId, "mal 2");
    await t.client.request("card.move", { cardId: second.id, to: "review" });
    await fail(t, second.id, second.evidenceId, "mal 3");
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base3);
  });

  test("la racha es del mismo owner: reasignar reinicia la cuenta", async () => {
    const t = await team();
    const coord = (await t.client.request("session.start", { personaId: "ada", projectDir: t.projectDir })) as { id: string };
    const workerA = launchWorker(t, coord.id, "Worker A");
    const workerB = launchWorker(t, coord.id, "Worker B");
    const { id, evidenceId } = await cardForVerdicts(t, workerA);
    const base = t.runtime.sessions[0]!.sent.length;
    await fail(t, id, evidenceId, "mal de A 1");
    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal de A 2");
    await t.client.request("card.assign", { cardId: id, ownerSessionId: workerB });
    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal de B 1");
    await Bun.sleep(10);
    expect(t.runtime.sessions[0]!.sent.length).toBe(base);

    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal de B 2");
    await t.client.request("card.move", { cardId: id, to: "review" });
    await fail(t, id, evidenceId, "mal de B 3");
    expect(t.runtime.sessions[0]!.sent.length).toBe(base + 1);
    expect(t.runtime.sessions[0]!.sent.at(-1)!.text).toMatch(/3 FAIL/);
  });
});

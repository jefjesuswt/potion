import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { afterTurn, countPersonaTurns, readTurn, roundOrder } from "../src/debates/debate-rules.ts";
import { DebateService } from "../src/debates/debate-service.ts";
import { createHubBus } from "../src/hub-events.ts";
import { DEBATE_HUMAN_ID, type Debate, type DebateGoal, type DebateTurn } from "../src/protocol/index.ts";
import { openDatabase } from "../src/store/database.ts";
import { DebateRepository } from "../src/store/debate-repository.ts";
import { FakeRuntime } from "./fakes/fake-runtime.ts";
import { startTestHub, tempHome } from "./fakes/fixtures.ts";

const ids = ["ada", "kai", "rex"];
const defaultGoal: DebateGoal = { kind: "choose", question: "¿Tabs o espacios?", options: ["Tabs", "Espacios"] };
const risksGoal: DebateGoal = { kind: "risks", question: "¿Qué puede salir mal?" };
const t = (personaId: string, round: number, passed = false): DebateTurn => ({ personaId, round, text: passed ? "" : "algo", passed, at: 0 });
const state = (turns: DebateTurn[], round = 0, maxTurns = 50) => ({ personaIds: ids, maxTurns, round, turns });

describe("reglas del debate", () => {
  test("cada ronda la abre otro y sigue el orden del grupo", () => {
    expect(roundOrder(ids, 0)).toEqual(["ada", "kai", "rex"]);
    expect(roundOrder(ids, 1)).toEqual(["kai", "rex", "ada"]);
  });

  test("[PASS] es pasar; [CLOSE] solo cierra si lo dice el coordinador", () => {
    expect(readTurn("[PASS]", false)).toEqual({ text: "", passed: true, close: false });
    expect(readTurn("Conclusión: X. [CLOSE]", true)).toEqual({ text: "Conclusión: X.", passed: false, close: true });
    expect(readTurn("Conclusión: X. [CLOSE]", false).close).toBe(false);
  });

  test("a mitad de ronda le toca al siguiente; al acabarla, abre la siguiente otro", () => {
    expect(afterTurn(state([t("ada", 0)]), false)).toEqual({ kind: "next", speaking: "kai", round: 0 });
    expect(afterTurn(state([t("ada", 0), t("kai", 0), t("rex", 0, true)]), false)).toEqual({ kind: "next", speaking: "kai", round: 1 });
  });

  test("manda la regla de que pasen todos menos quien abrió la ronda", () => {
    const turns = [t("ada", 0), t("kai", 0), t("rex", 0), t("kai", 1), t("rex", 1, true), t("ada", 1, true)];
    expect(afterTurn(state(turns, 1, 6), false)).toEqual({ kind: "end", endedBy: "others_passed" });
  });

  test("si pasan todos, se cierra", () => {
    const turns = [t("ada", 0, true), t("kai", 0, true), t("rex", 0, true)];
    expect(afterTurn(state(turns), false)).toEqual({ kind: "end", endedBy: "all_passed" });
  });

  test("el coordinador lo cierra, y el tope de turnos también", () => {
    expect(afterTurn(state([t("ada", 0)]), true)).toEqual({ kind: "end", endedBy: "coordinator" });
    expect(afterTurn(state([t("ada", 0), t("kai", 0)], 0, 2), false)).toEqual({ kind: "end", endedBy: "max_turns" });
  });
});

describe("servicio de debates", () => {
  test("da el turno en su sesión, pasa lo dicho al siguiente y se cierra cuando pasan los demás", async () => {
    const bus = createHubBus();
    const started: { personaId: string; text: string }[] = [];
    const sent: { sessionId: string; text: string }[] = [];
    const changes: Debate[] = [];
    bus.on("debate.changed", (d) => changes.push(d));
    let n = 0;
    const svc = new DebateService({
      sessions: {
        start: (i) => (started.push(i), { id: `s-${i.personaId}`, personaId: i.personaId } as never),
        notify: (sessionId, text) => void sent.push({ sessionId, text }),
      },
      members: (list) => list.map((id) => ({ id, name: id.toUpperCase(), role: id === "ada" ? "coordinador" : "worker" })),
      bus,
      newId: () => `d${++n}`,
    });
    svc.start();
    const reply = async (sessionId: string, text: string) => {
      bus.emit("session.event", { seq: 1, sessionId, ts: 0, event: { kind: "text", text } as never });
      bus.emit("session.event", { seq: 2, sessionId, ts: 0, event: { kind: "turn_end", outcome: "success", costUsd: 0 } as never });
      await Bun.sleep(0);
    };

    const d = svc.open({ topic: "¿Tabs o espacios?", personaIds: ["ada", "kai"], maxTurns: 10, goal: defaultGoal }, { kind: "human" });
    expect(started[0]).toMatchObject({ personaId: "ada" });
    expect(started[0]!.text).toContain("Eres el coordinador");

    await reply("s-ada", "Espacios.");
    expect(started[1]!.personaId).toBe("kai");
    expect(started[1]!.text).toContain("**ADA:** Espacios.");

    await reply("s-kai", "Tabs, por accesibilidad.");
    // Ronda 2: la abre Kai; Ada recibe solo lo nuevo.
    await reply("s-kai", "Insisto en tabs.");
    expect(sent.at(-1)).toMatchObject({ sessionId: "s-ada" });
    expect(sent.at(-1)!.text).toContain("**KAI:** Insisto en tabs.");
    expect(sent.at(-1)!.text).not.toContain("Espacios.");

    await reply("s-ada", "[PASS]");
    const last = changes.at(-1)!;
    expect(last).toMatchObject({ id: d.id, status: "closed", endedBy: "others_passed", speaking: null, outcome: { status: "drafting", moderatorId: "ada" } });
    expect(last.turns.map((x) => [x.personaId, x.round, x.passed])).toEqual([["ada", 0, false], ["kai", 0, false], ["kai", 1, false], ["ada", 1, true]]);
  });

  test("hacen falta dos personas que existan", () => {
    const svc = new DebateService({ sessions: { start: () => ({}) as never, notify: () => {} }, members: () => [], bus: createHubBus() });
    expect(() => svc.open({ topic: "x", personaIds: ["ada"], maxTurns: 5, goal: risksGoal }, { kind: "human" })).toThrow(/two personas/);
    expect(() => svc.open({ topic: "x", personaIds: ["ada", "kai"], maxTurns: 5, goal: risksGoal }, { kind: "human" })).toThrow(/don't exist/);
  });

  test("steer en marcha: todos los participantes (incluido quien estaba hablando) reciben la intervención en su siguiente turno y no gasta maxTurns", async () => {
    const bus = createHubBus();
    const started: { personaId: string; text: string }[] = [];
    const sent: { sessionId: string; text: string }[] = [];
    const svc = new DebateService({
      sessions: {
        start: (i) => (started.push(i), { id: `s-${i.personaId}`, personaId: i.personaId } as never),
        notify: (sessionId, text) => void sent.push({ sessionId, text }),
      },
      members: (list) => list.map((id) => ({ id, name: id.toUpperCase(), role: "worker" })),
      bus,
      newId: () => "d-steer",
    });
    svc.start();
    const reply = async (sessionId: string, text: string) => {
      bus.emit("session.event", { seq: 1, sessionId, ts: 0, event: { kind: "text", text } as never });
      bus.emit("session.event", { seq: 2, sessionId, ts: 0, event: { kind: "turn_end", outcome: "success", costUsd: 0 } as never });
      await Bun.sleep(0);
    };

    svc.open({ topic: "SQLite vs Postgres", personaIds: ["ada", "kai"], maxTurns: 4, goal: risksGoal }, { kind: "human" });
    await reply("s-ada", "SQLite es más simple.");
    // Ahora está pensando Kai; el usuario interviene a mitad del turno de Kai.
    const steered = svc.steer("d-steer", "Fijaos en el rendimiento con WAL.", { kind: "human" });
    expect(steered.turns.at(-1)).toMatchObject({ personaId: DEBATE_HUMAN_ID, text: "Fijaos en el rendimiento con WAL." });
    expect(countPersonaTurns(steered.turns)).toBe(1);

    // Kai termina su turno (que no vio el steer todavía).
    await reply("s-kai", "Postgres escala mejor.");
    // Ronda 2 la abre Kai: Kai DEBE recibir el steer humano ahora.
    expect(sent.at(-1)).toMatchObject({ sessionId: "s-kai" });
    expect(sent.at(-1)!.text).toContain("**Usuario (intervención):** Fijaos en el rendimiento con WAL.");

    await reply("s-kai", "Con WAL, SQLite aguanta bien para un usuario.");
    // Ahora le toca a Ada en ronda 2: Ada también DEBE recibir el steer humano.
    expect(sent.at(-1)).toMatchObject({ sessionId: "s-ada" });
    expect(sent.at(-1)!.text).toContain("**Usuario (intervención):** Fijaos en el rendimiento con WAL.");
    // Aunque hay 5 entradas en turns (4 de personas + 1 humana), aún no se cerró por maxTurns antes del 4º turno de persona.
    expect(svc.list()[0]!.status).toBe("running");
  });

  test("steer en un debate cerrado lo reabre en ronda nueva, amplía maxTurns si se agotaron y entrega la intervención", async () => {
    const bus = createHubBus();
    const sent: { sessionId: string; text: string }[] = [];
    const svc = new DebateService({
      sessions: {
        start: (i) => ({ id: `s-${i.personaId}`, personaId: i.personaId }) as never,
        notify: (sessionId, text) => void sent.push({ sessionId, text }),
      },
      members: (list) => list.map((id) => ({ id, name: id.toUpperCase(), role: "worker" })),
      bus,
      newId: () => "d-reopen",
    });
    svc.start();
    const reply = async (sessionId: string, text: string) => {
      bus.emit("session.event", { seq: 1, sessionId, ts: 0, event: { kind: "text", text } as never });
      bus.emit("session.event", { seq: 2, sessionId, ts: 0, event: { kind: "turn_end", outcome: "success", costUsd: 0 } as never });
      await Bun.sleep(0);
    };

    svc.open({ topic: "Tema", personaIds: ["ada", "kai"], maxTurns: 2, goal: risksGoal }, { kind: "human" });
    await reply("s-ada", "Uno.");
    await reply("s-kai", "Dos.");
    expect(svc.list()[0]).toMatchObject({ status: "closed", endedBy: "max_turns" });

    const reopened = svc.steer("d-reopen", "Ahora decidid el plan concreto.", { kind: "human" });
    expect(reopened).toMatchObject({ status: "running", endedBy: null, round: 1, speaking: "kai" });
    expect(reopened.maxTurns).toBeGreaterThan(2);
    expect(sent.at(-1)).toMatchObject({ sessionId: "s-kai" });
    expect(sent.at(-1)!.text).toContain("**Usuario (intervención):** Ahora decidid el plan concreto.");
  });

  test("persistencia en SQLite: sobreviven reinicios del hub y un debate en marcha se marca interrumpido y se puede reabrir", async () => {
    const dirs = tempHome();
    const dbPath = join(dirs.home, "hub.sqlite");
    const first = await startTestHub({ reuse: { dbPath, dirs }, extraRuntimes: { opencode: new FakeRuntime() } });
    const opened = (await first.client.request("debate.start", { topic: "Persistencia", personaIds: ["kai", "rex"], maxTurns: 6, goal: risksGoal })) as Debate;
    first.runtime.last.reply("Primer argumento.");
    await first.client.waitFor("debate.changed", (d) => d.turns.length === 1);
    first.client.close();
    await first.hub.close();

    // Reinicio del hub sobre la misma base de datos.
    const second = await startTestHub({ reuse: { dbPath, dirs }, extraRuntimes: { opencode: new FakeRuntime() } });
    try {
      const list = (await second.client.request("debates.list", {})) as Debate[];
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ id: opened.id, topic: "Persistencia", status: "closed", endedBy: "interrupted", speaking: null });
      expect(list[0]!.turns).toHaveLength(1);

      // Reabrirlo con steer retoma el debate en la misma base.
      const resumed = (await second.client.request("debate.steer", { debateId: opened.id, text: "Seguid con esto." })) as Debate;
      expect(resumed.status).toBe("running");
      expect(resumed.turns.at(-1)).toMatchObject({ personaId: DEBATE_HUMAN_ID, text: "Seguid con esto." });
    } finally {
      second.client.close();
      await second.hub.close();
    }
  });

  test("DebateRepository guarda y recupera seen y projectDir", () => {
    const db = openDatabase(":memory:");
    const repo = new DebateRepository(db);
    const debate: Debate = {
      id: "d1", topic: "t", goal: risksGoal, personaIds: ["ada", "kai"], moderatorId: "ada", maxTurns: 10, sessionIds: { ada: "s1" },
      turns: [], round: 0, speaking: "ada", status: "running", endedBy: null, createdAt: 1, updatedAt: 2,
    };
    repo.save({ debate, seen: { ada: 1 }, projectDir: "/tmp/p" });
    expect(repo.get("d1")).toEqual({ debate, seen: { ada: 1 }, projectDir: "/tmp/p" });
    db.close();
  });
});

import { describe, expect, test } from "bun:test";
import { afterTurn, readTurn, roundOrder } from "../src/debates/debate-rules.ts";
import { DebateService } from "../src/debates/debate-service.ts";
import { createHubBus } from "../src/hub-events.ts";
import type { Debate, DebateTurn } from "../src/protocol/index.ts";

const ids = ["ada", "kai", "rex"];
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
        send: (sessionId, text) => void sent.push({ sessionId, text }),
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

    const d = svc.open({ topic: "¿Tabs o espacios?", personaIds: ["ada", "kai"], maxTurns: 10 }, { kind: "human" });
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
    expect(last).toMatchObject({ id: d.id, status: "closed", endedBy: "others_passed", speaking: null });
    expect(last.turns.map((x) => [x.personaId, x.round, x.passed])).toEqual([["ada", 0, false], ["kai", 0, false], ["kai", 1, false], ["ada", 1, true]]);
  });

  test("hacen falta dos personas que existan", () => {
    const svc = new DebateService({ sessions: { start: () => ({}) as never, send: () => {} }, members: () => [], bus: createHubBus() });
    expect(() => svc.open({ topic: "x", personaIds: ["ada"], maxTurns: 5 }, { kind: "human" })).toThrow(/two personas/);
    expect(() => svc.open({ topic: "x", personaIds: ["ada", "kai"], maxTurns: 5 }, { kind: "human" })).toThrow(/don't exist/);
  });
});

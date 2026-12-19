// `duringTurn` en el user_message: la web marca «Queued» solo lo que llegó con
// el agente en un turno. Ni con el agente libre ni al reanudar una parada.
import { afterEach, describe, expect, test } from "bun:test";
import type { SessionSummary } from "../src/protocol/index.ts";
import { startTestHub } from "./fakes/fixtures.ts";

type TestHub = Awaited<ReturnType<typeof startTestHub>>;
let current: TestHub | null = null;
afterEach(async () => {
  current?.client.close();
  await current?.hub.close();
  current = null;
});

const turnEnd = { kind: "turn_end", outcome: "success", numTurns: 1, costUsd: 0, usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 } } as const;
const userMessages = async (t: TestHub, id: string) =>
  ((await t.client.request("session.history", { sessionId: id })) as { event: { kind: string; text?: string; duringTurn?: boolean } }[])
    .filter((h) => h.event.kind === "user_message")
    .map((h) => [h.event.text, h.event.duringTurn ?? false]);

describe("user_message.duringTurn", () => {
  test("solo el mensaje que llega con un turno en curso lleva la marca", async () => {
    const t = (current = await startTestHub());
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "empieza" })) as SessionSummary;
    await t.client.request("session.send", { sessionId: s.id, text: "en el turno", mode: "steer" });
    await t.client.request("session.send", { sessionId: s.id, text: "al final", mode: "queue" });
    t.runtime.last.cb.onEvent(turnEnd);
    await Bun.sleep(10);
    await t.client.request("session.send", { sessionId: s.id, text: "agente libre", mode: "steer" });
    expect(await userMessages(t, s.id)).toEqual([
      ["empieza", false],
      ["en el turno", true],
      ["al final", true],
      ["agente libre", false],
    ]);
  });

  test("parada a mitad de turno: el mensaje que la reanuda no lleva la marca", async () => {
    const t = (current = await startTestHub());
    const s = (await t.client.request("session.start", { personaId: "kai", projectDir: t.projectDir, text: "empieza" })) as SessionSummary;
    t.hub.sessions.stop(s.id);
    await Bun.sleep(10);
    await t.client.request("session.send", { sessionId: s.id, text: "reanuda", mode: "steer" });
    expect((await userMessages(t, s.id)).at(-1)).toEqual(["reanuda", false]);
  });
});

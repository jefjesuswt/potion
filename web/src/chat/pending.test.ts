// Mensaje en cola: el hub marca `duringTurn` si llego con el agente en un turno;
// espera hasta la siguiente herramienta (steer en claude) o el cierre del turno.
import { describe, expect, test } from "bun:test";
import { eventsToItems, type QueueHints } from "./transcript.ts";
import type { SessionEventPayload } from "./chatTypes.ts";

const at = (seq: number, event: SessionEventPayload["event"]): SessionEventPayload => ({ seq, sessionId: "s", ts: seq, event });
const user = (seq: number, text: string, duringTurn = false, mode: "steer" | "queue" | "interrupt" = "steer") =>
  at(seq, { kind: "user_message", text, mode, ...(duringTurn ? { duringTurn } : {}) });
const tool = (seq: number) => at(seq, { kind: "tool_use", toolUseId: `t${seq}`, name: "bash" });
const result = (seq: number) => at(seq, { kind: "tool_result", toolUseId: "t", summary: "ok" });
const end = (seq: number) => at(seq, { kind: "turn_end", outcome: "success" });
const pending = (ev: SessionEventPayload[], hints: QueueHints = { steerMidTurn: true }) =>
  eventsToItems(ev, hints).filter((i) => i.kind === "user").map((i) => [i.text, !!i.pending]);

describe("queued message", () => {
  test("only what the hub recorded during a turn is pending", () => {
    expect(pending([user(1, "go"), tool(2), user(3, "also this", true)])).toEqual([["go", false], ["also this", true]]);
  });

  test("a steer is delivered at the next tool result", () => {
    expect(pending([user(1, "go"), tool(2), user(3, "also", true), result(4)])[1]).toEqual(["also", false]);
  });

  test("a queue message waits for the end of the turn, not the tool result", () => {
    const mid = [user(1, "go"), tool(2), user(3, "later", true, "queue"), result(4)];
    expect(pending(mid)[1]).toEqual(["later", true]);
    expect(pending([...mid, at(5, { kind: "turn_end", outcome: "interrupted" })])[1]).toEqual(["later", false]);
  });

  test("a runtime without mid-turn steer keeps a steer queued until the turn ends", () => {
    const mid = [user(1, "go"), tool(2), user(3, "also", true), result(4)];
    expect(pending(mid, { steerMidTurn: false })[1]).toEqual(["also", true]);
    expect(pending([...mid, end(5)], { steerMidTurn: false })[1]).toEqual(["also", false]);
  });

  test("a runtime error closes the queue", () => {
    expect(pending([user(1, "go"), tool(2), user(3, "also", true), at(4, { kind: "runtime_error", message: "boom" })])[1]).toEqual(["also", false]);
  });

  test("a stop mid-turn: the message that resumes is not pending and clears the old one", () => {
    // No turn_end after the stop; the resume message arrives without duringTurn.
    const ev = [user(1, "go"), tool(2), user(3, "old", true, "queue"), user(4, "resume"), at(5, { kind: "text", messageId: "m", text: "x" })];
    expect(pending(ev)).toEqual([["go", false], ["old", false], ["resume", false]]);
  });

  test("interrupt messages and agent notices are never marked", () => {
    const ev = [user(1, "go"), tool(2), user(3, "cut", true, "interrupt"), at(4, { kind: "user_message", text: "note", mode: "queue", duringTurn: true, from: { kind: "potion", topic: "child_turn" } })];
    expect(eventsToItems(ev, { steerMidTurn: true }).some((i) => i.pending)).toBe(false);
  });
});

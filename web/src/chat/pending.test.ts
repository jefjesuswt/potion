// Mensaje en cola: tu mensaje con un turno abierto espera hasta la siguiente
// herramienta (steer) o el fin del turno (queue); con el agente libre, no.
import { describe, expect, test } from "bun:test";
import { eventsToItems, type QueueHints } from "./transcript.ts";
import type { SessionEventPayload } from "./chatTypes.ts";

const at = (seq: number, event: SessionEventPayload["event"]): SessionEventPayload => ({ seq, sessionId: "s", ts: seq, event });
const user = (seq: number, text: string, mode: "steer" | "queue" | "interrupt" = "steer") => at(seq, { kind: "user_message", text, mode });
const pending = (ev: SessionEventPayload[], hints: QueueHints = { steerMidTurn: true }) => eventsToItems(ev, hints).filter((i) => i.kind === "user").map((i) => [i.text, !!i.pending]);

describe("queued message", () => {
  test("a message that opens the turn is not pending", () => {
    expect(pending([user(1, "go"), at(2, { kind: "text", messageId: "m", text: "ok" })])).toEqual([["go", false]]);
  });

  test("a steer sent mid-turn waits for the next tool result", () => {
    const mid = [user(1, "go"), at(2, { kind: "tool_use", toolUseId: "t", name: "bash" }), user(3, "also this")];
    expect(pending(mid)).toEqual([["go", false], ["also this", true]]);
    expect(pending([...mid, at(4, { kind: "tool_result", toolUseId: "t", summary: "ok" })])).toEqual([["go", false], ["also this", false]]);
  });

  test("a queue message waits for the end of the turn, not the tool result", () => {
    const mid = [user(1, "go"), at(2, { kind: "tool_use", toolUseId: "t", name: "bash" }), user(3, "later", "queue"), at(4, { kind: "tool_result", toolUseId: "t" })];
    expect(pending(mid)[1]).toEqual(["later", true]);
    expect(pending([...mid, at(5, { kind: "turn_end", outcome: "interrupted" })])[1]).toEqual(["later", false]);
  });

  test("after the turn ends a new message is not pending; interrupt never is", () => {
    const ev = [user(1, "go"), at(2, { kind: "turn_end", outcome: "success" }), user(3, "next"), user(4, "cut", "interrupt")];
    expect(pending(ev)).toEqual([["go", false], ["next", false], ["cut", false]]);
  });

  test("agent notices never count as yours", () => {
    const ev = [user(1, "go"), at(2, { kind: "user_message", text: "note", mode: "queue", from: { kind: "potion", topic: "child_turn" } })];
    expect(eventsToItems(ev).some((i) => i.pending)).toBe(false);
  });

  test("a turn cut by a runtime error closes the queue: the next message is not pending", () => {
    const ev = [user(1, "go"), at(2, { kind: "tool_use", toolUseId: "t", name: "bash" }), at(3, { kind: "runtime_error", message: "boom" }), user(4, "resume")];
    expect(pending(ev)).toEqual([["go", false], ["resume", false]]);
  });

  test("a stop leaves no turn_end: after the rest point a new message is not pending", () => {
    const stopped = [user(1, "go"), at(2, { kind: "tool_use", toolUseId: "t", name: "bash" })];
    // Without the hint the old turn looks open (that is the bug the hint fixes).
    expect(pending([...stopped, user(3, "resume")])[1]).toEqual(["resume", true]);
    expect(pending([...stopped, user(3, "resume")], { steerMidTurn: true, restSeq: 2 })[1]).toEqual(["resume", false]);
    // Sent before the rest point it was pending; the stop clears it too.
    const midTurn = [...stopped, user(3, "also"), at(4, { kind: "text", messageId: "m", text: "x" })];
    expect(pending(midTurn, { steerMidTurn: true, restSeq: 3 })[1]).toEqual(["also", false]);
  });

  test("a runtime without mid-turn steer keeps a steer queued until the turn ends", () => {
    const mid = [user(1, "go"), at(2, { kind: "tool_use", toolUseId: "t", name: "bash" }), user(3, "also"), at(4, { kind: "tool_result", toolUseId: "t" })];
    expect(pending(mid, { steerMidTurn: false })[1]).toEqual(["also", true]);
    expect(pending([...mid, at(5, { kind: "turn_end", outcome: "success" })], { steerMidTurn: false })[1]).toEqual(["also", false]);
  });
});

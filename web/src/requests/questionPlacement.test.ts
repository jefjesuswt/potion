// Tests de colocación de preguntas (clarify.md estados 10/11/13): respondidas
// en su `tool_use`, pendientes al final, resueltas sin `tool_use` por fecha, y
// `session.history` paginado con `afterSeq` hasta agotar.
import { describe, expect, test } from "bun:test";
import {
  fetchFullHistory,
  interleaveFeed,
  splitQuestionSets,
  type FeedMessage,
  type StoredEvent,
} from "./questionPlacement.ts";
import { answeredSet, clarifySet, expiredSet } from "./fixtures.ts";

const M = (key: string, ts: number, toolUseId?: string): FeedMessage => ({ key, ts, toolUseId });

describe("splitQuestionSets", () => {
  test("respondida con tool_use va inline; pendiente al final; el resto a history", () => {
    const answered = { ...answeredSet, toolUseId: "toolu_1" };
    const expired = { ...expiredSet, toolUseId: "toolu_x" };
    const { inline, trailing, history } = splitQuestionSets(
      "s-1",
      [answered, clarifySet, expired],
      new Set(["toolu_1"]),
    );
    expect(inline.get("toolu_1")?.id).toBe("qs-ask-1");
    expect(trailing.map((s) => s.id)).toEqual(["qs-clarify-1"]);
    expect(history.map((s) => s.id)).toEqual(["qs-exp-1"]);
  });

  test("only the session counts, ordered by createdAt", () => {
    const other = { ...clarifySet, id: "qs-other", sessionId: "s-2" };
    const { trailing } = splitQuestionSets("s-1", [clarifySet, other], new Set());
    expect(trailing.map((s) => s.id)).toEqual(["qs-clarify-1"]);
  });
});

describe("interleaveFeed", () => {
  test("resolved without tool_use goes by date, never at the end with pending", () => {
    const expired = { ...expiredSet, createdAt: 1500 };
    const entries = interleaveFeed([M("a", 1000), M("b", 2000)], [expired]);
    expect(entries.map((e) => (e.kind === "message" ? e.item.key : `q:${e.set.id}`))).toEqual([
      "a",
      "q:qs-exp-1",
      "b",
    ]);
  });

  test("without history returns messages as-is", () => {
    expect(interleaveFeed([M("a", 1)], []).length).toBe(1);
  });
});

describe("fetchFullHistory", () => {
  const ev = (seq: number | null, ts: number): StoredEvent => ({ seq, ts, event: { kind: "text" } });

  test("paginates with afterSeq until exhausted (state 13)", () => {
    const pages = [[ev(1, 1), ev(2, 2)], [ev(3, 3)], []];
    const seen: Array<number | undefined> = [];
    return fetchFullHistory(async (_t, p) => {
      seen.push(p.afterSeq);
      return pages.shift() ?? [];
    }, "s-1", 2).then((all) => {
      expect(all.map((e) => e.seq)).toEqual([1, 2, 3]);
      expect(seen).toEqual([undefined, 2]);
    });
  });

  test("no progress means nothing more to ask (ephemerals without seq)", () => {
    return fetchFullHistory(async () => [ev(null, 1), ev(null, 2)], "s-1", 2).then((all) => {
      expect(all.length).toBe(2);
    });
  });
});

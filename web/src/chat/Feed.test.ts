// Tool calls agrupadas: el use lleva nombre+resumen y el result de la misma
// llamada se pliega dentro (nada de JSON crudo, nada de filas vacías).
import { describe, expect, test } from "bun:test";
import { eventsToItems, groupNotices, toolInputLines, type FeedItem } from "./transcript.ts";
import type { SessionEventPayload } from "./chatTypes.ts";

function stored(seq: number, event: SessionEventPayload["event"]): SessionEventPayload {
  return { seq, sessionId: "s-1", ts: 1_000 + seq, event };
}

describe("tool calls agrupadas", () => {
  test("use + result with the same id render as one row with name, summary and output", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "lists the folder", input: { cmd: "ls" } }),
      stored(2, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "salida", output: "a.txt\n" }),
    ]);
    expect(items.length).toBe(1);
    expect(items[0].kind).toBe("tool");
    expect(items[0].text).toContain("bash");
    expect(items[0].text).toContain("lists the folder");
    expect(items[0].tool?.output).toBe("a.txt\n");
    expect(items[0].tool?.isError).toBe(false);
  });

  test("orphan result and use without result each show their own summary", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_result", toolUseId: "t9", isError: true, summary: "failed", output: "boom" }),
      stored(2, { kind: "tool_use", toolUseId: "t2", name: "read", summary: "lee f", input: { path: "f" } }),
    ]);
    expect(items.length).toBe(2);
    expect(items[0].text).toContain("failed");
    expect(items[1].text).toContain("read");
  });

  test("name never renders empty even without a summary", () => {
    const items = eventsToItems([stored(1, { kind: "tool_use", toolUseId: "t3", name: "bash" })]);
    expect(items.length).toBe(1);
    expect(items[0].text).toBe("bash");
  });

  test("input renders as key: value lines, no raw JSON", () => {
    expect(toolInputLines({ cmd: "ls", flags: ["-a"] })).toEqual(["cmd: ls", "flags:", "  - -a"]);
    expect(toolInputLines("already text")).toEqual(["already text"]);
  });

  test("in parallel the result finds its use even with another call in between", () => {
    const items = eventsToItems([
      stored(1, { kind: "tool_use", toolUseId: "t1", name: "bash", summary: "primera", input: { cmd: "a" } }),
      stored(2, { kind: "tool_use", toolUseId: "t2", name: "read", summary: "segunda", input: { path: "b" } }),
      stored(3, { kind: "tool_result", toolUseId: "t1", isError: false, summary: "salida", output: "salida P1\n" }),
    ]);
    expect(items.length).toBe(2);
    expect(items[0].tool?.output).toBe("salida P1\n");
    expect(items[0].text).toContain("bash");
    expect(items[1].tool?.output).toBeUndefined();
    expect(items[1].text).toContain("read");
  });
});

describe("back-to-back notices from the same thread", () => {
  const notice = (key: string, sid: string): FeedItem => ({
    key,
    kind: "text",
    text: `aviso ${key}`,
    from: { kind: "agent", sessionId: sid, personaId: "gum" },
    ts: 1,
  });

  test("two back-to-back notices from the same thread render as one group", () => {
    const rows = groupNotices([notice("a1", "s-1"), notice("a2", "s-1")]);
    expect(rows.length).toBe(1);
    expect("group" in rows[0]!).toBe(true);
  });

  test("a single notice is not grouped", () => {
    const rows = groupNotices([notice("a1", "s-1")]);
    expect(rows.length).toBe(1);
    expect("group" in rows[0]!).toBe(false);
  });

  test("different threads render in separate groups", () => {
    const rows = groupNotices([notice("a1", "s-1"), notice("a2", "s-2")]);
    expect(rows.length).toBe(2);
    expect(rows.every((r) => !("group" in r))).toBe(true);
  });
});

describe("attachments of your message", () => {
  test("a user_message keeps its attachments so the feed can show thumbnails", () => {
    const att = { id: "a1", name: "sunset.jpg", mime: "image/jpeg", size: 11_000, kind: "image" };
    const [withFiles, plain] = eventsToItems([
      stored(1, { kind: "user_message", text: " ", mode: "steer", attachments: [att] }),
      stored(2, { kind: "user_message", text: "hi", mode: "steer" }),
    ]);
    expect(withFiles.attachments).toEqual([att]);
    expect(plain.attachments).toBeUndefined();
  });
});

// J3 (chat como Compose): streaming por text_delta, fin de turno con coste,
// markdown, herramientas sin JSON crudo, mini cards de Potion y grupos.
import { describe, expect, test } from "bun:test";
import { parseBlocks, parseInline } from "./markdown.ts";
import { contextTokens, eventsToItems, formatUsd, toolInputLines, turnEndText } from "./transcript.ts";
import { groupLabel, groupTools, miniCard, toolDetail, toolKind, toolStatus } from "./toolView.ts";
import { composerPlaceholder } from "./Composer.tsx";
import { headerStateLabel, sessionLabel } from "./ChatHeader.tsx";
import type { SessionEventPayload } from "./chatTypes.ts";
import { threadsByAgent } from "./threads.ts";

const ev = (seq: number, event: SessionEventPayload["event"]): SessionEventPayload => ({ seq, sessionId: "s", ts: seq, event });

describe("transcript", () => {
  test("text_delta streams into one item and the final text replaces it", () => {
    const live = eventsToItems([ev(1, { kind: "text_delta", messageId: "m", delta: "Hay " }), ev(2, { kind: "text_delta", messageId: "m", delta: "1" })]);
    expect(live).toHaveLength(1);
    expect(live[0]).toMatchObject({ kind: "text", text: "Hay 1", streaming: true });
    const done = eventsToItems([
      ev(1, { kind: "text_delta", messageId: "m", delta: "Hay" }),
      ev(2, { kind: "text", messageId: "m", text: "Hay 1 commit" }),
    ]);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ text: "Hay 1 commit", streaming: false });
  });

  test("turn_end and runtime_error become rows", () => {
    const items = eventsToItems([ev(1, { kind: "turn_end", outcome: "success", costUsd: 0.012 }), ev(2, { kind: "runtime_error", message: "boom" })]);
    expect(items.map((i) => i.kind)).toEqual(["turn_end", "error"]);
    expect(turnEndText("success", 0.012)).toBe("Turn finished · $0.01");
    expect(turnEndText("interrupted", 0)).toBe("Interrupted");
    expect(formatUsd(0.001)).toBe("<$0.01");
  });

  test("the hub summary already carries the tool name: no «Bash — Bash ·»", () => {
    const [it] = eventsToItems([ev(1, { kind: "tool_use", toolUseId: "t", name: "Bash", summary: "Bash · git log --oneline", input: {} })]);
    expect(it!.text).toBe("Bash · git log --oneline");
    expect(toolDetail(it!.tool!)).toBe("git log --oneline");
  });
});

describe("tools", () => {
  const ask = { name: "AskUserQuestion", summary: 'AskUserQuestion · {"questions":[{"question":"Which platform?"', input: { questions: [{ question: "Which platform?" }] } };
  test("JSON summaries become a human detail", () => {
    expect(toolDetail(ask)).toBe("Which platform?");
    expect(toolDetail({ name: "X", summary: 'X · {"a":1}', input: { a: 1 } })).toBe("");
  });

  test("kind per tool and status per result", () => {
    expect(toolKind("Bash")).toBe("terminal");
    expect(toolKind("Read")).toBe("read");
    expect(toolKind("mcp__potion__card_move")).toBe("potion");
    expect(toolStatus({ name: "Bash", summary: "", done: false }, true)).toBe("running");
    expect(toolStatus({ name: "Bash", summary: "", done: true, isError: true }, true)).toBe("error");
    expect(toolStatus({ name: "Bash", summary: "", done: true }, false)).toBe("ok");
  });

  test("Potion tools and delegation are mini cards", () => {
    expect(miniCard({ name: "mcp__potion__card_move", summary: "", input: { cardId: "x", to: "review" } })).toEqual({ title: "Moved a card to Review", detail: "" });
    expect(miniCard({ name: "Task", summary: "", input: { description: "Find the bug" } })?.detail).toBe("Find the bug");
    expect(miniCard({ name: "Bash", summary: "" })).toBeNull();
  });

  test("three or more plain tools in a row fold into a group", () => {
    const items = eventsToItems([
      ev(1, { kind: "tool_use", toolUseId: "a", name: "Bash", summary: "Bash · ls" }),
      ev(2, { kind: "tool_use", toolUseId: "b", name: "Read", summary: "Read · a.ts" }),
      ev(3, { kind: "tool_use", toolUseId: "c", name: "Bash", summary: "Bash · pwd" }),
      ev(4, { kind: "text", messageId: "m", text: "done" }),
    ]);
    const rows = groupTools(items);
    expect(rows).toHaveLength(2);
    expect("tools" in rows[0]! && groupLabel(rows[0].tools)).toBe("Ran 3 tools · Bash, Read");
    expect(groupTools(items.slice(0, 2))).toHaveLength(2);
  });
});

describe("tool input without raw JSON", () => {
  const noJson = (lines: string[]) => {
    for (const l of lines) expect(l).not.toMatch(/[{}\[\]"]/);
  };
  test("TodoWrite: list of objects as indented items", () => {
    const lines = toolInputLines({ todos: [{ content: "Fix the header", status: "in_progress" }, { content: "Run tests", status: "pending" }] });
    expect(lines).toEqual(["todos:", "  - content: Fix the header", "    status: in_progress", "  - content: Run tests", "    status: pending"]);
    noJson(lines);
  });
  test("MultiEdit and AskUserQuestion: nested objects and arrays", () => {
    const multi = toolInputLines({ file_path: "a.ts", edits: [{ old_string: "x", new_string: "y", replace_all: false }] });
    expect(multi).toContain("  - old_string: x");
    expect(multi).toContain("    replace_all: false");
    noJson(multi);
    const ask = toolInputLines({ questions: [{ question: "Which platform?", options: [{ label: "Android" }, { label: "Desktop" }], multiSelect: false }] });
    expect(ask).toContain("  - question: Which platform?");
    expect(ask).toContain("      - label: Android");
    noJson(ask);
    expect(toolInputLines({ tags: [] })).toEqual(["tags: (empty)"]);
  });
});

describe("markdown", () => {
  test("fenced block, bold and inline code", () => {
    const b = parseBlocks("Hay **1 commit**:\n\n```\ncd9e21c init\n```\n\nEl autor `cd9e21c`.");
    expect(b.map((x) => x.kind)).toEqual(["para", "code", "para"]);
    expect(b[1]).toEqual({ kind: "code", lang: "", text: "cd9e21c init" });
    expect(parseInline("a **b** `c` snake_case")).toEqual([
      { kind: "text", text: "a " },
      { kind: "bold", children: [{ kind: "text", text: "b" }] },
      { kind: "text", text: " " },
      { kind: "code", text: "c" },
      { kind: "text", text: " snake_case" },
    ]);
  });

  test("unclosed fence while streaming runs to the end; lists group", () => {
    expect(parseBlocks("```ts\nconst a")[0]).toEqual({ kind: "code", lang: "ts", text: "const a" });
    expect(parseBlocks("- a\n- b")[0]).toMatchObject({ kind: "list", ordered: false });
  });
});

describe("header and composer texts", () => {
  test("like Compose", () => {
    expect(headerStateLabel("idle")).toBe("Ready");
    expect(headerStateLabel("running")).toBe("Working");
    expect(sessionLabel("Ada · plan fase 2")).toBe("plan fase 2");
    expect(composerPlaceholder("Kai", false, false)).toBe("Message to resume the session…");
    expect(composerPlaceholder("Kai", true, true)).toBe("Message Kai to steer…");
    expect(composerPlaceholder("Kai", true, false)).toBe("Message Kai…");
  });
});

describe("agent threads", () => {
  const t = (id: string, personaId: string, at: number) => ({ id, personaId, title: id, state: "idle" as const, updatedAt: at });
  test("one row per agent with its latest thread, newest first; the rest are counted", () => {
    const r = threadsByAgent([t("a1", "ada", 1), t("g1", "gum", 5), t("a2", "ada", 9), t("g2", "gum", 2), t("r1", "remy", 3)]);
    expect(r.shown.map((x) => x.id)).toEqual(["a2", "g1", "r1"]);
    expect(r.more).toBe(2);
  });
});

describe("context tokens", () => {
  const usage = { inputTokens: 1_000, outputTokens: 9_000, cacheReadTokens: 100_000, cacheCreationTokens: 3_000 };
  test("last measured turn, averaged over its requests", () => {
    const end = (seq: number, u: typeof usage, numTurns: number) => ev(seq, { kind: "turn_end", outcome: "success", usage: u, numTurns });
    const empty = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheCreationTokens: 0 };
    expect(contextTokens([end(1, usage, 1), end(2, usage, 2), end(3, empty, 1)])).toBe(52_000);
    expect(contextTokens([ev(1, { kind: "text", text: "hi" })])).toBe(0);
  });
});

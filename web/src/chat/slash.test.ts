// Slash commands in any position of the composer: trigger detection, filtering
// and insertion without touching URLs or paths.
import { describe, expect, test } from "bun:test";
import { applySlashSelection, commandSourceLabel, filterSlashCommands, slashPending, slashTrigger, type SlashCommand } from "./slash.ts";
import { eventsToItems } from "./transcript.ts";
import { sendErrorCode } from "./send-error.ts";
import type { SessionEventPayload } from "./chatTypes.ts";

const COMMANDS: SlashCommand[] = [
  { name: "compact", description: "Summarize the conversation", source: "builtin" },
  { name: "clear", description: "Start over", source: "builtin" },
  { name: "deploy", description: "Deploy the project", source: "project" },
  { name: "design", description: "Design a screen", source: "command" },
  { name: "caveman", description: "Talk short", source: "skill" },
  { name: "ponytail:review", description: "Plugin review", source: "plugin" },
];

describe("slashTrigger", () => {
  test("opens at the start and after whitespace anywhere in the message", () => {
    expect(slashTrigger("/", 1)).toEqual({ start: 0, end: 1, query: "", leading: true });
    expect(slashTrigger("please /des", 11)).toEqual({ start: 7, end: 11, query: "des", leading: false });
    expect(slashTrigger("line one\n/rev", 13)).toEqual({ start: 9, end: 13, query: "rev", leading: false });
    expect(slashTrigger("a /de b", 5)).toEqual({ start: 2, end: 5, query: "de", leading: false });
  });

  test("does not open inside URLs or paths", () => {
    expect(slashTrigger("http://example.com/a", 21)).toBeNull();
    expect(slashTrigger("see a/b here", 13)).toBeNull();
    expect(slashTrigger("path /tmp/file", 14)).toBeNull();
    expect(slashTrigger("https://x.dev/command", 21)).toBeNull();
  });

  test("does not open without a boundary before the slash", () => {
    expect(slashTrigger("x/des", 5)).toBeNull();
    expect(slashTrigger("(/des", 5)).toBeNull();
    expect(slashTrigger("hola ", 5)).toBeNull();
  });

  test("only considers the token under the caret", () => {
    expect(slashTrigger("one /de two", 7)).toEqual({ start: 4, end: 7, query: "de", leading: false });
    expect(slashTrigger("/de two", 3)).toEqual({ start: 0, end: 3, query: "de", leading: true });
    expect(slashTrigger("/dep", 0)).toBeNull();
  });

  test("stops at punctuation stuck after the token and ignores comma-suffixed words", () => {
    expect(slashTrigger("Run /des, then", 8)).toEqual({ start: 4, end: 8, query: "des", leading: false });
    expect(slashTrigger("claude, /design,", 16)).toBeNull();
  });
});

describe("filterSlashCommands", () => {
  test("filters by name, case-insensitive, keeping the order", () => {
    const t = slashTrigger("hello /re", 9)!;
    expect(filterSlashCommands(COMMANDS, t).map((c) => c.name)).toEqual(["ponytail:review"]);
    const start = slashTrigger("/C", 2)!;
    expect(filterSlashCommands(COMMANDS, start).map((c) => c.name)).toEqual(["compact", "clear", "caveman"]);
    expect(filterSlashCommands(COMMANDS, slashTrigger("/RE", 3)!).map((c) => c.name)).toEqual(["ponytail:review"]);
  });

  test("builtins only show when the slash token starts the message, even with arguments after", () => {
    expect(filterSlashCommands(COMMANDS, slashTrigger("/", 1)!).map((c) => c.name)).toEqual([
      "compact",
      "clear",
      "deploy",
      "design",
      "caveman",
      "ponytail:review",
    ]);
    expect(filterSlashCommands(COMMANDS, slashTrigger("please /", 8)!).map((c) => c.name)).toEqual([
      "deploy",
      "design",
      "caveman",
      "ponytail:review",
    ]);
    expect(filterSlashCommands(COMMANDS, slashTrigger("/comp focus on tests", 5)!).map((c) => c.name)).toContain("compact");
    expect(filterSlashCommands(COMMANDS, slashTrigger("/compact please", 8)!).map((c) => c.name)).toContain("compact");
    expect(filterSlashCommands(COMMANDS, slashTrigger("please /compact", 15)!).map((c) => c.name)).not.toContain("compact");
  });

  test("inline commands are hidden when the runtime does not expand them", () => {
    const inline = slashTrigger("please /des", 11)!;
    expect(filterSlashCommands(COMMANDS, inline, { inline: true }).map((c) => c.name)).toEqual(["design"]);
    expect(filterSlashCommands(COMMANDS, inline, { inline: false })).toEqual([]);
    const leading = slashTrigger("/des", 4)!;
    expect(filterSlashCommands(COMMANDS, leading, { inline: false }).map((c) => c.name)).toEqual(["design"]);
  });

  test("origin labels are English", () => {
    expect(COMMANDS.map((c) => commandSourceLabel(c.source))).toEqual([
      "Integrated",
      "Integrated",
      "Project",
      "Command",
      "Skill",
      "Plugin",
    ]);
  });
});

describe("applySlashSelection", () => {
  test("inserts the chosen command where the slash token was, keeping the rest", () => {
    expect(applySlashSelection("please /des now", slashTrigger("please /des now", 11)!, "design")).toEqual({
      text: "please /design now",
      caret: 15,
    });
    expect(applySlashSelection("please /des", slashTrigger("please /des", 11)!, "design")).toEqual({
      text: "please /design ",
      caret: 15,
    });
    expect(applySlashSelection("/co", slashTrigger("/co", 3)!, "compact")).toEqual({ text: "/compact ", caret: 9 });
  });

  test("keeps punctuation right after the caret", () => {
    expect(applySlashSelection("Run /des, then", slashTrigger("Run /des, then", 8)!, "design")).toEqual({
      text: "Run /design, then",
      caret: 11,
    });
  });
});

describe("slashPending", () => {
  test("blocks Enter while commands are still loading for a slash token", () => {
    const trigger = slashTrigger("/co", 3)!;
    expect(slashPending(trigger, null, true)).toBe(true);
    expect(slashPending(trigger, null, false)).toBe(false);
    expect(slashPending(trigger, COMMANDS, true)).toBe(false);
    expect(slashPending(null, null, true)).toBe(false);
  });
});

describe("command lines and errors in the chat", () => {
  test("user_message with command becomes command_line, normal ones stay bubbles", () => {
    const stored = (seq: number, event: SessionEventPayload["event"]): SessionEventPayload => ({ seq, sessionId: "s", ts: seq, event });
    const items = eventsToItems([
      stored(1, { kind: "user_message", text: "/compact", mode: "steer", command: "compact" }),
      stored(2, { kind: "user_message", text: "/tmp es una carpeta", mode: "steer" }),
    ]);
    expect(items[0]).toMatchObject({ kind: "command", command: "compact", text: "/compact" });
    expect(items[1]).toMatchObject({ kind: "user", text: "/tmp es una carpeta" });
  });

  test("runtime rejection of a slash command maps to command_error", () => {
    expect(sendErrorCode("The claude runtime doesn't support /nope here. Type / to see the commands it has.")).toBe("command_error");
    expect(sendErrorCode("The opencode runtime doesn't support /nope here. Type / to see the commands it has.")).toBe("command_error");
    expect(sendErrorCode("The session is queued; it starts when there's a free slot.")).toBe("send_pending_error");
  });
});

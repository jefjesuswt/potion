// Ajustes (ajustes.md 1-5, conocimiento.md, memoria-reflect.md): índice con
// una fila por sección, General con controles del kit (sin nativos), Tools del
// editor de personas y la lógica pura de Knowledge y Learnings.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { SettingsIndex } from "./Settings.tsx";
import { SettingsGeneral } from "./General.tsx";
import { SettingsChat } from "./ChatSettings.tsx";
import { ToolRulesSection } from "../persona/ToolRulesSection.tsx";
import { MEMORY_MAX, USER_MAX, compactionNotice, groupPending, isMemoryFull, usageTone, type MemoryProposal } from "./learnings.ts";

const html = (el: React.ReactElement): string => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);
const NATIVE = /<select|type="checkbox"|type="radio"/;

describe("settings index (ajustes.md 1-3)", () => {
  test("one row per section and the learnings row, no badge without pending", () => {
    const out = html(<SettingsIndex />);
    for (const id of ["general", "chat", "notifications", "knowledge", "personas", "learnings", "hub"]) {
      expect(out).toContain(`data-testid="settings_nav_${id}"`);
    }
    expect(out).toContain("Learnings to review");
    expect(out).not.toContain("learnings_badge");
    expect(out).not.toMatch(NATIVE);
  });
});

describe("general (SettingsSections.kt GeneralSection)", () => {
  test("theme choices, reduce motion switch and read-only language", () => {
    const out = html(<SettingsGeneral />);
    expect(out).toContain('data-testid="settings_section_general"');
    for (const id of ["theme_choice_system", "theme_choice_light", "theme_choice_dark"]) expect(out).toContain(id);
    expect(out).toContain('role="switch"');
    expect(out).toContain('data-testid="reduce_motion_toggle"');
    expect(out).toContain("The app is in English for now");
    expect(out).toContain("Keyboard shortcuts");
    expect(out).not.toMatch(NATIVE);
  });
});

describe("chat (ajustes.md 6)", () => {
  test("show agent messages switch, off by default", () => {
    const out = html(<SettingsChat />);
    expect(out).toContain('data-testid="settings_section_chat"');
    expect(out).toMatch(/role="switch" aria-checked="false"[^>]*data-testid="show_agent_messages"/);
    expect(out).toContain("Show agent messages in chat");
    expect(out).not.toMatch(NATIVE);
  });
});

describe("persona tools section (permisos-persona.md 1, 3)", () => {
  test("Kai: rows with Allow · Ask · Deny and the custom chip", () => {
    const kai = { allow: ["Read", "Grep", "Glob", "mcp__potion__board_get"], deny: ["Bash(git push *)", "Bash(rm -rf *)"] };
    const out = renderToStaticMarkup(<ToolRulesSection tools={kai} onChange={() => {}} />);
    expect(out).toMatch(/data-testid="tool_rule_read" data-state="allow"/);
    expect(out).toMatch(/data-testid="tool_rule_git_push" data-state="deny"/);
    expect(out).toMatch(/data-testid="tool_rule_rm_rf" data-state="deny"/);
    expect(out).toMatch(/data-testid="tool_rule_web" data-state="ask"/);
    for (const s of ["allow", "ask", "deny"]) expect(out).toContain(`tool_rule_edit_${s}`);
    expect(out).toContain('data-testid="tool_custom_0"');
    expect(out).toContain("✓ mcp__potion__board_get");
    expect(out).toContain('data-testid="tool_custom_remove_0"');
    expect(out).toContain("Add a rule, e.g. Bash(npm test)");
  });
});

const prop = (id: string, personaId: string, status: MemoryProposal["status"] = "pending", replaces?: string[]): MemoryProposal => ({
  id, personaId, sessionId: "s", line: `- ${id}`, reason: "r", status, createdAt: 0, resolvedAt: null, replaces,
});

describe("knowledge and learnings logic", () => {
  test("usage tone warns past 85 % and errs over the limit", () => {
    expect(usageTone(104, MEMORY_MAX)).toBe("info");
    expect(usageTone(1871, MEMORY_MAX)).toBe("warn");
    expect(usageTone(1376, USER_MAX)).toBe("err");
  });
  test("pending grouped by persona, in order, paged", () => {
    const list = [prop("a", "kai"), prop("b", "ada"), prop("c", "kai"), prop("d", "kai", "approved")];
    expect(groupPending(list, 20).map((g) => [g.personaId, g.items.map((i) => i.id)])).toEqual([
      ["kai", ["a", "c"]],
      ["ada", ["b"]],
    ]);
    const many = Array.from({ length: 25 }, (_, i) => prop(`p${i}`, "kai"));
    expect(groupPending(many, 20)[0]!.items).toHaveLength(20);
  });
  test("compaction notice and memory_full detection", () => {
    expect(compactionNotice(undefined)).toBeNull();
    expect(compactionNotice(["x"])).toBe("Replaces 1 line");
    expect(compactionNotice(["x", "y"])).toBe("Replaces 2 lines");
    expect(isMemoryFull(new Error("MEMORY.md is full (max 2200 chars). Clear space before approving."))).toBe(true);
    expect(isMemoryFull(new Error("network down"))).toBe(false);
  });
});

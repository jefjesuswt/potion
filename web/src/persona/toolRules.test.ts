// permisos-persona.md estados 1-5 con los datos de prueba de Kai, y la misma
// tabla que protocol/examples/tool-rules.json (la de Compose y GPUI).
import { describe, expect, test } from "bun:test";
import { TOOL_RULES, customRules, personaId, stateOf, withCustom, withState, withoutCustom } from "./toolRules.ts";

const kai = { allow: ["Read", "Grep", "Glob", "mcp__potion__board_get"], deny: ["Bash(git push *)", "Bash(rm -rf *)"] };
const rule = (id: string) => TOOL_RULES.find((r) => r.id === id)!;

describe("tool rules (permisos-persona.md)", () => {
  test("catalog: the nine shared rules with English labels", () => {
    expect(TOOL_RULES.map((r) => r.id)).toEqual(["read", "edit", "bash", "git_read", "git_commit", "git_push", "git_force", "rm_rf", "web"]);
    expect(rule("rm_rf").label).toBe("Delete folders (rm -rf)");
  });
  test("state 1: read in Allow, git_push and rm_rf in Deny, the rest in Ask", () => {
    expect(stateOf(kai, rule("read"))).toBe("allow");
    expect(stateOf(kai, rule("git_push"))).toBe("deny");
    expect(stateOf(kai, rule("rm_rf"))).toBe("deny");
    for (const id of ["edit", "bash", "git_read", "git_commit", "git_force", "web"]) expect(stateOf(kai, rule(id))).toBe("ask");
  });
  test("a rule only half in allow is Ask", () => {
    expect(stateOf({ allow: ["Read"], deny: [] }, rule("read"))).toBe("ask");
  });
  test("state 2: rm_rf to Ask leaves it in neither list", () => {
    const t = withState(kai, rule("rm_rf"), "ask");
    expect(t.deny).not.toContain("Bash(rm -rf *)");
    expect(t.allow).not.toContain("Bash(rm -rf *)");
    expect(t.deny).toContain("Bash(git push *)");
  });
  test("moving between Allow and Deny takes the rules out of the other list", () => {
    const t = withState(kai, rule("git_push"), "allow");
    expect(t.allow).toContain("Bash(git push *)");
    expect(t.deny).not.toContain("Bash(git push *)");
  });
  test("state 3: custom rules outside the catalog", () => {
    expect(customRules(kai)).toEqual([{ rule: "mcp__potion__board_get", allowed: true }]);
  });
  test("state 4: add a custom rule; empty or repeated does nothing", () => {
    const t = withCustom(kai, "  Bash(npm test) ", true);
    expect(t.allow.at(-1)).toBe("Bash(npm test)");
    expect(withCustom(t, "Bash(npm test)", false)).toBe(t);
    expect(withCustom(t, "   ", true)).toBe(t);
    expect(customRules(withCustom(kai, "Bash(curl *)", false)).at(-1)).toEqual({ rule: "Bash(curl *)", allowed: false });
  });
  test("state 5: remove a custom rule from its list", () => {
    const t = withoutCustom(kai, { rule: "mcp__potion__board_get", allowed: true });
    expect(t.allow).toEqual(["Read", "Grep", "Glob"]);
    expect(customRules(t)).toEqual([]);
  });
  test("persona id from the name, like Compose", () => {
    expect(personaId("L\u00eda P\u00e9rez")).toBe("lia-perez");
    expect(personaId("  Kai 2 ")).toBe("kai-2");
  });
});

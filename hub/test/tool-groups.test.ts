import { describe, expect, test } from "bun:test";
import { BROWSER_CAPABILITY } from "../src/browser/browser-mcp.ts";
import { TOOL_GROUPS, type HubToolInfo } from "../src/coordinator/tool-groups.ts";
import { HubToolset } from "../src/coordinator/hub-toolset.ts";
import { CREW_TOOLS } from "../src/crew/crew-tools.ts";
import { composePersonaPrompt } from "../src/personas/prompt-composer.ts";
import { UNIVERSAL_HUB_TOOLS } from "../src/questions/clarify-tool.ts";
import { BUNDLED_ROLES } from "../src/roles/bundled-roles.ts";
import { RoleRepository } from "../src/roles/role-repository.ts";

const roles = new RoleRepository([], () => {}, BUNDLED_ROLES);

function toolset() {
  return new HubToolset({
    dispatch: (async () => ({})) as never,
    queries: { list: () => [] } as never,
    worktrees: {} as never,
    questions: {} as never,
    search: {} as never,
    crew: {} as never,
    permissions: { request: (async () => ({ behavior: "deny" })) } as never,
  });
}

function capsFor(roleId: string): { role: { name: string; hubTools: string[] }; caps: HubToolInfo[] } {
  const role = roles.get(roleId);
  const tools = toolset().forSession(
    { sessionId: "s1", personaId: "p1", projectDir: "/tmp/p" },
    [...role.hubTools, ...UNIVERSAL_HUB_TOOLS, ...CREW_TOOLS],
  );
  const caps: HubToolInfo[] = tools.map((t) => ({ name: t.name, group: t.group, hint: t.hint }));
  if (role.hubTools.includes("browser")) caps.push(BROWSER_CAPABILITY);
  return { role: { name: role.name, hubTools: role.hubTools }, caps };
}

function workerCaps(): { role: { id: string; name: string; hubTools: string[] }; caps: HubToolInfo[] } {
  const { role, caps } = capsFor("worker");
  return { role: { id: "worker", ...role }, caps };
}

const persona = { name: "W", role: "worker", soul: "", memoryIndex: "", memoryDir: "/tmp/m" } as never;

describe("mapa de capacidades (0051 §1)", () => {
  test("estado 3: toda herramienta del catálogo tiene grupo declarado y pista corta", () => {
    const defs = toolset().definitions;
    expect(defs.length).toBeGreaterThan(10);
    const groups = new Set(TOOL_GROUPS.map((g) => g.id));
    for (const d of defs) {
      expect(groups.has(d.group), `${d.name}: grupo desconocido`).toBe(true);
      const words = d.hint.trim().split(/\s+/).filter(Boolean).length;
      expect(words >= 1 && words <= 6, `${d.name}: pista de ${words} palabras («${d.hint}»)`).toBe(true);
    }
  });

  test("estado 1: el worker ve sus grupos y solo sus herramientas (sin grupos vacíos)", () => {
    const { caps } = workerCaps();
    const prompt = composePersonaPrompt(persona, { name: "Worker", contract: "" } as never, caps, "");
    expect(prompt).toContain("# Herramientas de Potion");
    for (const label of ["Hablar con el usuario", "Coordinar el trabajo", "Memoria", "Buscar en la web"]) {
      expect(prompt, `falta grupo «${label}»`).toContain(label);
    }
    // Hueco 1 de Gum (PR #121): el worker no tiene herramientas de Equipo; el grupo no aparece.
    expect(prompt).not.toContain("Equipo");
    for (const tool of ["board_get (lee tarjetas)", "card_move (mueve)", "harness_run (prueba gates)"]) {
      expect(prompt, `falta «${tool}»`).toContain(tool);
    }
    for (const tool of ["harness_save", "session_start", "persona_save", "card_create", "verdict_submit", "persona_permissions"]) {
      expect(prompt, `sobra «${tool}»`).not.toContain(tool);
    }
  });

  test("estado 2: sin herramientas del hub no hay sección", () => {
    const prompt = composePersonaPrompt(persona, { name: "Worker", contract: "" } as never, [], "");
    expect(prompt).not.toContain("# Herramientas de Potion");
  });

  test("estado 4: el navegador entra en el mapa solo si el rol lo tiene", () => {
    const { caps } = workerCaps();
    const withBrowser = composePersonaPrompt(persona, { name: "Worker", contract: "" } as never, caps, "");
    expect(withBrowser).toContain("browser (navegador compartido)");
    const without = caps.filter((c) => c.name !== "browser");
    const noBrowser = composePersonaPrompt(persona, { name: "Worker", contract: "" } as never, without, "");
    expect(noBrowser).not.toContain("browser");
    // La sección de comportamiento de progreso/subagentes se queda.
    expect(withBrowser).toContain("# Progreso y subagentes");
  });

  test("otro rol, otro juego: el revisor no promete lo que no tiene", () => {
    const { caps } = capsFor("revisor");
    const prompt = composePersonaPrompt(persona, { name: "Revisor", contract: "" } as never, caps, "");
    expect(prompt).toContain("# Herramientas de Potion");
    for (const tool of ["board_get (lee tarjetas)", "card_comment (comenta)", "verdict_submit (da veredicto)"]) {
      expect(prompt, `falta «${tool}»`).toContain(tool);
    }
    for (const tool of ["card_move", "harness_run", "session_start", "persona_save", "browser"]) {
      expect(prompt, `sobra «${tool}»`).not.toContain(tool);
    }
    expect(prompt).not.toContain("Equipo");
  });
});

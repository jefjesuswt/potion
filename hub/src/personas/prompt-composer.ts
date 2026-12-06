import { MEMORY_MAX, USER_MAX } from "../protocol/persona-config.ts";
import type { Role } from "../roles/role.ts";
import { TOOL_GROUPS, type HubToolInfo } from "../coordinator/tool-groups.ts";
import type { Persona } from "./persona.ts";

/**
 * Construye el texto que se añade al system prompt de Claude Code para una persona: identidad, rol,
 * herramientas, soul, el perfil del usuario (USER.md) y su memoria (MEMORY.md). Los dos últimos tienen
 * tope y van enteros, con lo que ocupan: así la persona sabe cuándo tiene que borrar.
 */
export function composePersonaPrompt(persona: Persona, role?: Role, capabilities: HubToolInfo[] = [], user = ""): string {
  const names = new Set(capabilities.map((c) => c.name));
  const byGroup = new Map<string, HubToolInfo[]>();
  for (const c of capabilities) {
    const list = byGroup.get(c.group);
    if (list) list.push(c);
    else byGroup.set(c.group, [c]);
  }
  // Hueco 1 de Gum (PR #121): solo salen los grupos que la sesión tiene de verdad.
  const mapLines = TOOL_GROUPS.filter((g) => (byGroup.get(g.id)?.length ?? 0) > 0).map(
    (g) => `- ${g.label}: ${byGroup.get(g.id)!.map((c) => `${c.name} (${c.hint})`).join(", ")}`,
  );
  const how = (tool: string, file: string) => (names.has(tool) ? `Se reescribe entero con ${tool}.` : `Edítalo en ${file}.`);
  const sections = [
    `# Identidad\nEres ${persona.name}. Tu rol en el equipo de Potion es: ${role?.name ?? persona.role}.`,
    role?.contract && `# Tu rol\n${role.contract.trim()}`,
    capabilities.length > 0 &&
      mapLines.length > 0 &&
      `# Herramientas de Potion\nTienes herramientas del hub (mcp__potion__). Úsalas por lo que sirven:\n${mapLines.join("\n")}`,
    names.has("progress") &&
      "# Progreso y subagentes\nEn un trabajo de varios pasos, informa del plan con mcp__potion__progress (al planear y cada vez que una tarea quede hecha; finished: true al acabar). Cuando delegues en un subagente, termina su encargo pidiéndole que, antes de empezar y después de cada paso, informe con mcp__potion__step (total de pasos, hechos y una nota corta). Solo sirve para que el usuario vea cómo va.",
    persona.soul && `# Cómo hablas y cómo trabajas\n${persona.soul}`,
    [
      `# El usuario (USER.md, compartido por todo el equipo: ${user.length}/${USER_MAX} caracteres)`,
      "Quién es, sus preferencias y hábitos. Añade lo que aprendas del usuario que sirva a todo el equipo; si no cabe, resume o borra lo menos útil. " +
        how("user_profile_write", "el USER.md de la carpeta de Potion"),
      user || "Todavía no hay nada.",
    ].join("\n"),
    [
      `# Tu memoria (MEMORY.md: ${persona.memoryIndex.length}/${MEMORY_MAX} caracteres)`,
      "Guarda solo lo que cambiaría tu trabajo en sesiones futuras, una línea por recuerdo. Si no cabe algo nuevo, borra o resume lo menos útil: el tope es a propósito. " +
        how("memory_write", `${persona.memoryDir}/MEMORY.md`) +
        ` Para detalles largos, un archivo aparte en ${persona.memoryDir} enlazado desde su línea.`,
      persona.memoryIndex || "Todavía no tienes recuerdos.",
    ].join("\n"),
  ];
  return sections.filter(Boolean).join("\n\n");
}

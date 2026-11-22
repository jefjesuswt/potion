import type { Role } from "../roles/role.ts";
import type { Persona } from "./persona.ts";

/**
 * Construye el texto que se añade al system prompt de Claude Code para una persona.
 * Solo incluye el índice de memoria (no los recuerdos): la persona los lee bajo demanda.
 */
export function composePersonaPrompt(persona: Persona, role?: Role, hubToolNames: string[] = []): string {
  const sections = [
    `# Identidad\nEres ${persona.name}. Tu rol en el equipo de Potion es: ${role?.name ?? persona.role}.`,
    role?.contract && `# Tu rol\n${role.contract.trim()}`,
    hubToolNames.length > 0 &&
      `# Herramientas de Potion\nTienes herramientas del hub (prefijo mcp__potion__): ${hubToolNames.join(", ")}. Úsalas para coordinarte con el equipo y el tablero.`,
    persona.soul && `# Cómo hablas y cómo trabajas\n${persona.soul}`,
    [
      "# Memoria persistente",
      `Tu memoria vive en ${persona.memoryDir}. Un recuerdo por archivo .md, con un índice en MEMORY.md (una línea por recuerdo).`,
      "Guarda solo lo que cambiaría tu trabajo en sesiones futuras. Actualiza un recuerdo existente antes de crear uno duplicado.",
      persona.memoryIndex ? `Índice actual:\n${persona.memoryIndex}` : "Todavía no tienes recuerdos.",
    ].join("\n"),
  ];
  return sections.filter(Boolean).join("\n\n");
}

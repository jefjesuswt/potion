import type { Persona } from "./persona.ts";

/**
 * Construye el texto que se añade al system prompt de Claude Code para una persona.
 * Solo incluye el índice de memoria (no los recuerdos): la persona los lee bajo demanda.
 */
export function composePersonaPrompt(persona: Persona): string {
  const sections = [
    `# Identidad\nEres ${persona.name}. Tu rol en el equipo de Potion es: ${persona.role}.`,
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

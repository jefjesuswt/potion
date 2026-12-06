/**
 * Grupos del mapa de capacidades del prompt (docs/decisions/0051 §1).
 * Viven aquí una sola vez: el orden y la etiqueta mandan en `# Herramientas de Potion`.
 * Un grupo sin herramientas en la sesión no aparece (hueco 1 de Gum, PR #121).
 */
export const TOOL_GROUPS = [
  { id: "usuario", label: "Hablar con el usuario" },
  { id: "coordinar", label: "Coordinar el trabajo" },
  { id: "equipo", label: "Equipo" },
  { id: "memoria", label: "Memoria" },
  { id: "buscar", label: "Buscar en la web" },
] as const;

export type ToolGroup = (typeof TOOL_GROUPS)[number]["id"];

/** Lo que el prompt promete de cada herramienta: nombre, grupo y pista de una línea (≤ 6 palabras). */
export type HubToolInfo = { name: string; group: ToolGroup; hint: string };

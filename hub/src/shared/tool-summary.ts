const MAX = 160;

/**
 * Resumen legible de lo que va a hacer una herramienta. Se usa en el chat (tool_use)
 * y en las peticiones de permiso, para que ambos muestren lo mismo.
 */
export function summarizeToolInput(toolName: string, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const pick = (key: string) => (typeof i[key] === "string" ? (i[key] as string) : undefined);
  const text =
    pick("command") ??
    pick("file_path") ??
    pick("path") ??
    pick("pattern") ??
    pick("url") ??
    pick("query") ??
    pick("description") ??
    JSON.stringify(i);
  return truncate(`${toolName} · ${text}`);
}

export function truncate(text: string, max = MAX): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

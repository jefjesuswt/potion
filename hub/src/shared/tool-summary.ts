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

const OUTPUT_MAX = 4_000;

/**
 * Salida de una herramienta para mostrarla tal cual (con saltos de línea). Si es muy larga se queda
 * con el principio y el final, que es lo que suele importar en una salida de terminal.
 */
export function clipOutput(text: string, max = OUTPUT_MAX): string {
  const t = text.replace(/\s+$/, "");
  if (t.length <= max) return t;
  const head = Math.floor(max * 0.4);
  const tail = max - head;
  return `${t.slice(0, head)}\n… (${t.length - max} characters omitted) …\n${t.slice(t.length - tail)}`;
}

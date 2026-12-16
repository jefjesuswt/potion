// Líneas de un diff unificado (PanelData.kt `diffLines` / `diffBody`).
export type DiffKind = "added" | "removed" | "hunk" | "context";

/** Sin la cabecera de git (diff, index, ---, +++): todo lo anterior al primer `@@`. */
export function diffBody(diff: string): Array<{ kind: DiffKind; text: string }> {
  const lines = diff.replace(/\n+$/, "").split("\n");
  const start = lines.findIndex((l) => l.startsWith("@@"));
  if (start < 0) return [];
  return lines.slice(start).map((text) => ({
    kind: text.startsWith("@@") ? "hunk" : text.startsWith("+") ? "added" : text.startsWith("-") ? "removed" : "context",
    text,
  }));
}

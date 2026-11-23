/** Un recuerdo del índice de memoria de una persona (una línea de MEMORY.md). */
export type MemoryNote = { title: string; file: string; hook: string };

/**
 * Lee el índice `MEMORY.md`: una línea por recuerdo con la forma `- [Título](archivo.md) — gancho`.
 * Las líneas que no siguen el formato (títulos, texto suelto) se ignoran.
 */
export function parseMemoryIndex(index: string): MemoryNote[] {
  const notes: MemoryNote[] = [];
  for (const line of index.split("\n")) {
    const m = /^\s*[-*]\s*\[([^\]]+)\]\(([^)]+)\)\s*(?:[—–-]\s*(.*))?$/.exec(line);
    if (m) notes.push({ title: m[1]!.trim(), file: m[2]!.trim(), hook: (m[3] ?? "").trim() });
  }
  return notes;
}

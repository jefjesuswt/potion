/** Lee un ReadableStream de bytes línea a línea (NDJSON de CLI externos como opencode o agy). */
export async function* readLines(stream: ReadableStream<Uint8Array>): AsyncIterable<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of stream) {
    buffer += decoder.decode(chunk, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      yield buffer.slice(0, nl);
      buffer = buffer.slice(nl + 1);
    }
  }
  if (buffer) yield buffer;
}

/** Una línea NDJSON como objeto, o null si no es un objeto JSON (avisos, líneas a medias, ruido de la CLI). */
export function parseJsonLine<T>(raw: string): T | null {
  const s = raw.trim();
  if (!s.startsWith("{")) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

// ?token= de emparejar (emparejar.md estado 5): puro para poder probarlo
// con `bun test` sin DOM. main.tsx lo usa para guardar y limpiar la URL.
export function extractQueryToken(search: string): string | null {
  const q = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const t = q.get("token")?.trim();
  return t ? t : null;
}

/** El `search` sin el parámetro token (conserva el resto, p. ej. `?x=1&token=a` → `?x=1`). */
export function withoutTokenParam(search: string): string {
  const q = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  q.delete("token");
  const rest = q.toString();
  return rest ? `?${rest}` : "";
}

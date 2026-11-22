/** Ruta absoluta de un ejecutable del PATH, o error claro si no está. */
export function findExecutable(name: string): string {
  const path = Bun.which(name);
  if (!path) throw new Error(`No encuentro "${name}" en el PATH.`);
  return path;
}

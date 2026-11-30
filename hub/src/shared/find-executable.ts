/** Ruta absoluta de un ejecutable del PATH, o error claro si no está. */
export function findExecutable(name: string): string {
  const path = Bun.which(name);
  if (!path) throw new Error(`Can't find "${name}" in the PATH.`);
  return path;
}

import { createHash } from "node:crypto";
import type { RunCommand } from "../shared/run-command.ts";

/**
 * Huella del estado de una carpeta de trabajo: commit actual + archivos cambiados + su diff.
 * Si cambia después de pasar los gates, hay que volver a pasarlos. Sin git, undefined: no se puede
 * saber si cambió, así que nunca cuenta como "ya pasó".
 * `.potion/` (evidencia, el propio harness.json) no cuenta: adjuntar evidencia no obliga a repetir.
 */
// ponytail: de los archivos sin seguimiento solo entra el nombre, no el contenido; si hace falta, hashearlos.
const NOT_POTION = [":(exclude).potion"];

export function workspaceFingerprint(dir: string, run: RunCommand): string | undefined {
  const head = run(["git", "rev-parse", "HEAD"], dir);
  if (!head.ok) return undefined;
  const status = run(["git", "status", "--porcelain", "--untracked-files=all", "--", ".", ...NOT_POTION], dir);
  const diff = run(["git", "diff", "HEAD", "--", ".", ...NOT_POTION], dir);
  if (!status.ok || !diff.ok) return undefined;
  return createHash("sha256").update(head.out).update("\0").update(status.out).update("\0").update(diff.out).digest("hex").slice(0, 16);
}

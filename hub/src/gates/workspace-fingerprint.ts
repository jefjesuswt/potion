import { createHash } from "node:crypto";
import type { RunCommand } from "../shared/run-command.ts";

/**
 * Huella del estado de una carpeta de trabajo: commit actual + archivos cambiados + su diff + contenido de los archivos sin seguimiento.
 * Si cambia después de pasar los gates, hay que volver a pasarlos. Sin git, undefined: no se puede
 * saber si cambió, así que nunca cuenta como "ya pasó".
 * `.potion/` (evidencia, el propio harness.json) no cuenta: adjuntar evidencia no obliga a repetir.
 */
const NOT_POTION = [":(exclude).potion"];

export function workspaceFingerprint(dir: string, run: RunCommand): string | undefined {
  const head = run(["git", "rev-parse", "HEAD"], dir);
  if (!head.ok) return undefined;
  const status = run(["git", "status", "--porcelain", "--untracked-files=all", "--", ".", ...NOT_POTION], dir);
  const diff = run(["git", "diff", "HEAD", "--", ".", ...NOT_POTION], dir);
  const untracked = untrackedContentHashes(dir, run);
  if (!status.ok || !diff.ok || untracked === undefined) return undefined;
  return createHash("sha256").update(head.out).update("\0").update(status.out).update("\0").update(diff.out).update("\0").update(untracked).digest("hex").slice(0, 16);
}

const HASH_CHUNK = 200; // límite de argumentos por comando

/** `git diff` no ve los archivos sin seguimiento: sus hashes de contenido entran aparte. */
function untrackedContentHashes(dir: string, run: RunCommand): string | undefined {
  const list = run(["git", "ls-files", "--others", "--exclude-standard", "-z", "--", ".", ...NOT_POTION], dir);
  if (!list.ok) return undefined;
  const files = list.out.split("\0").filter(Boolean);
  let out = "";
  for (let i = 0; i < files.length; i += HASH_CHUNK) {
    const hashed = run(["git", "hash-object", "--", ...files.slice(i, i + HASH_CHUNK)], dir);
    if (!hashed.ok) return undefined;
    out += hashed.out;
  }
  return out;
}

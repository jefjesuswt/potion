import { createHash } from "node:crypto";
import { lstatSync, readlinkSync } from "node:fs";
import { join } from "node:path";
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
  // `git hash-object` no acepta enlaces (p. ej. hub/node_modules enlazado al repo en un worktree):
  // entra su destino en la huella, así que cambiarlo obliga a repetir los gates.
  const links = new Set(files.filter((f) => isLink(join(dir, f))));
  let out = files
    .filter((f) => links.has(f))
    .map((f) => `${f}\0${linkTarget(join(dir, f))}\0`)
    .join("");
  const regular = files.filter((f) => !links.has(f));
  for (let i = 0; i < regular.length; i += HASH_CHUNK) {
    const hashed = run(["git", "hash-object", "--", ...regular.slice(i, i + HASH_CHUNK)], dir);
    if (hashed.ok) {
      out += hashed.out;
      continue;
    }
    // Algo del lote no se puede hashear (socket, permiso, se borró a mitad): uno a uno, saltando lo que falle.
    for (const f of regular.slice(i, i + HASH_CHUNK)) {
      const one = run(["git", "hash-object", "--", f], dir);
      if (one.ok) out += one.out;
      else out += `unhashable:${f}\0`;
    }
  }
  return out;
}

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function linkTarget(path: string): string {
  try {
    return readlinkSync(path);
  } catch {
    return "";
  }
}

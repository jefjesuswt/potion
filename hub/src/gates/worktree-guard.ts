import type { RunCommand } from "../shared/run-command.ts";

/**
 * Guardia del worktree (tarjeta f31560ab): los gates corrían sobre el worktree de la sesión owner,
 * y si el worker trabajaba en otra carpeta ese worktree seguía limpio en main — verde sin probar nada.
 * `isCleanVsMain` dice si [dir] no tiene cambios respecto a `origin/main` (ni commits ni archivos
 * sin confirmar, sin contar `.potion/`): entonces pedir review se rechaza. `undefined` si no se
 * puede saber (sin git o sin `origin/main`): no bloquea.
 */
const NOT_POTION = [":(exclude).potion"];

/** Commit actual de la carpeta, si hay git. */
export function worktreeHead(dir: string, run: RunCommand): string | undefined {
  const head = run(["git", "rev-parse", "HEAD"], dir);
  return head.ok ? head.out.trim() : undefined;
}

/** Archivos pendientes de confirmar (sin `.potion/`); undefined si no se sabe. */
export function hasUncommittedChanges(dir: string, run: RunCommand): boolean | undefined {
  const status = run(["git", "status", "--porcelain", "--untracked-files=all", "--", ".", ...NOT_POTION], dir);
  if (!status.ok) return undefined;
  return status.out.trim() !== "";
}

/** true = limpio sobre main (rechazar review); false = tiene cambios; undefined = no se sabe. */
export function isCleanVsMain(dir: string, run: RunCommand): boolean | undefined {
  const repo = run(["git", "rev-parse", "--git-dir"], dir);
  if (!repo.ok) return undefined;
  const base = run(["git", "rev-parse", "--verify", "origin/main"], dir);
  if (!base.ok) return undefined;
  const status = run(["git", "status", "--porcelain", "--untracked-files=all", "--", ".", ...NOT_POTION], dir);
  if (!status.ok) return undefined;
  if (status.out.trim()) return false;
  const ahead = run(["git", "rev-list", "--count", "origin/main..HEAD", "--", ".", ...NOT_POTION], dir);
  if (!ahead.ok) return undefined;
  // Sin archivos pendientes y sin commits propios encima de origin/main, los gates probarían main.
  // (Si HEAD va por detrás, tampoco está tu cambio: también limpio.)
  return ahead.out.trim() === "0";
}

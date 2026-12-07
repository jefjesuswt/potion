import { existsSync, symlinkSync } from "node:fs";
import { join } from "node:path";

/**
 * Enlaza `hub/node_modules` del repo en el worktree nuevo: 0 disco extra (el hub trae
 * binarios pesados por plataforma) y `typecheck`/`tests` funcionan sin pasos manuales.
 * Si no se puede, no rompe nada: el gate lo dirá con una línea clara (gate-runner).
 */
export function ensureHubDepsLinked(repoDir: string, workDir: string): boolean {
  const from = join(repoDir, "hub", "node_modules");
  const to = join(workDir, "hub", "node_modules");
  try {
    if (!existsSync(from) || existsSync(to)) return false;
    symlinkSync(from, to);
    return true;
  } catch {
    return false;
  }
}

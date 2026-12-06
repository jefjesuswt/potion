import { dirname, resolve } from "node:path";
import { runCommand, type RunCommand } from "../shared/run-command.ts";
import { gitDirs, isLinkedWorktree } from "./git-dirs.ts";

/**
 * El environment de una carpeta (docs/features/selector-environment.md): el proyecto al que pertenece.
 * - La carpeta de los chats sin carpeta → null («No environment»).
 * - Un worktree enlazado de git (el de un worker o de la arena) → la carpeta del repo principal.
 * - Cualquier otra → ella misma.
 * Se calcula al crear la sesión o la tarjeta, cuando el worktree aún existe.
 */
export function environmentOf(projectDir: string, chatsDir?: string, run: RunCommand = runCommand): string | null {
  if (chatsDir && resolve(projectDir) === resolve(chatsDir)) return null;
  const dirs = gitDirs(projectDir, run);
  // En un worktree enlazado, git-dir es <repo>/.git/worktrees/<nombre> y git-common-dir es <repo>/.git.
  return dirs && isLinkedWorktree(dirs) && dirs.commonDir.endsWith("/.git") ? dirname(dirs.commonDir) : projectDir;
}

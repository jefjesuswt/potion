import { runCommand, type RunCommand } from "../shared/run-command.ts";

/** `gitDir` de la carpeta y `commonDir` del repo (en un worktree enlazado son distintos), en absoluto. */
export type GitDirs = { gitDir: string; commonDir: string };

/** Los directorios git de `projectDir`, o null si no es un repo. */
export function gitDirs(projectDir: string, run: RunCommand = runCommand): GitDirs | null {
  const r = run(["git", "-C", projectDir, "rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir"]);
  if (!r.ok) return null;
  const [gitDir, commonDir] = r.out.trim().split("\n");
  return gitDir && commonDir ? { gitDir, commonDir } : null;
}

/** Un worktree enlazado (el de un worker o de la arena), no el repo principal. */
export const isLinkedWorktree = (d: GitDirs | null): boolean => !!d && d.gitDir !== d.commonDir;

import { existsSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { DomainError } from "../shared/domain-error.ts";
import { runCommand } from "../shared/run-command.ts";
import { ensureHubDepsLinked } from "./js-deps.ts";

export type Worktree = { dir: string; branch: string };

/**
 * Crea un git worktree por sesión, fuera del repo (en `<root>/<repo>-<id>`), en una rama
 * `potion/<id>` que parte del HEAD actual. Así cada worker tiene su copia y no se pisan.
 */
export class WorktreeManager {
  constructor(private readonly root: string) {}

  create(repoDir: string, sessionId: string): Worktree {
    const top = git(repoDir, ["rev-parse", "--show-toplevel"]);
    if (!top.ok) throw new DomainError("invalid", `Not a git repository: ${repoDir}`);
    const short = sessionId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
    const repo = top.out.trim();
    const dir = join(this.root, `${basename(repo)}-${short}`);
    const branch = `potion/${short}`;
    if (existsSync(dir)) throw new DomainError("invalid", `Worktree ${dir} already exists`);
    mkdirSync(this.root, { recursive: true });
    const add = git(repo, ["worktree", "add", "-b", branch, dir, "HEAD"]);
    if (!add.ok) throw new DomainError("invalid", `Couldn't create the worktree: ${add.err.trim()}`);
    ensureHubDepsLinked(repo, dir); // mejor esfuerzo: sin node_modules el gate lo dice claro
    return { dir, branch };
  }

  /** Borra el worktree y su rama (la arena, con los intentos que no se quedan). Lo que falle se ignora: ya no sirve. */
  remove(repoDir: string, wt: Worktree): void {
    git(repoDir, ["worktree", "remove", "--force", wt.dir]);
    git(repoDir, ["branch", "-D", wt.branch]);
  }
}

function git(cwd: string, args: string[]) {
  return runCommand(["git", "-C", cwd, ...args]);
}

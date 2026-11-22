import { existsSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { DomainError } from "../shared/domain-error.ts";

export type Worktree = { dir: string; branch: string };

/**
 * Crea un git worktree por sesión, fuera del repo (en `<root>/<repo>-<id>`), en una rama
 * `potion/<id>` que parte del HEAD actual. Así cada worker tiene su copia y no se pisan.
 */
export class WorktreeManager {
  constructor(private readonly root: string) {}

  create(repoDir: string, sessionId: string): Worktree {
    const top = git(repoDir, ["rev-parse", "--show-toplevel"]);
    if (!top.ok) throw new DomainError("invalid", `No es un repositorio git: ${repoDir}`);
    const short = sessionId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 8);
    const repo = top.out.trim();
    const dir = join(this.root, `${basename(repo)}-${short}`);
    const branch = `potion/${short}`;
    if (existsSync(dir)) throw new DomainError("invalid", `Ya existe el worktree ${dir}`);
    mkdirSync(this.root, { recursive: true });
    const add = git(repo, ["worktree", "add", "-b", branch, dir, "HEAD"]);
    if (!add.ok) throw new DomainError("invalid", `No pude crear el worktree: ${add.err.trim()}`);
    return { dir, branch };
  }
}

function git(cwd: string, args: string[]): { ok: boolean; out: string; err: string } {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "pipe", stderr: "pipe" });
  return { ok: r.exitCode === 0, out: r.stdout.toString(), err: r.stderr.toString() };
}

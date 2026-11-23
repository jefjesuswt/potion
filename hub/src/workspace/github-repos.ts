import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { DomainError } from "../shared/domain-error.ts";
import { runCommand, type RunCommand } from "../shared/run-command.ts";

export type GithubRepo = { nameWithOwner: string; description: string; isPrivate: boolean; updatedAt: string };

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * Repos de tu cuenta de GitHub a través de `gh` (que ya tiene tu sesión): listarlos y clonarlos
 * en una carpeta del equipo del hub para trabajar en ellos. El hub no guarda ni ve tu token.
 */
export class GithubRepos {
  constructor(private readonly run: RunCommand = runCommand) {}

  list(limit = 100): GithubRepo[] {
    const r = this.run(["gh", "repo", "list", "--limit", String(limit), "--json", "nameWithOwner,description,isPrivate,updatedAt"]);
    if (!r.ok) throw new DomainError("unavailable", `No pude listar tus repos con gh: ${firstLine(r.err)}`);
    const repos = JSON.parse(r.out) as GithubRepo[];
    return repos.map((x) => ({ ...x, description: x.description ?? "" })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** Clona en `<parentDir>/<nombre>`. Si ya está clonado ahí, lo reutiliza. */
  clone(repo: string, parentDir: string): { path: string } {
    if (!REPO.test(repo)) throw new DomainError("invalid", `Repo no válido: ${repo} (usa dueño/nombre)`);
    if (!existsSync(parentDir) || !statSync(parentDir).isDirectory()) throw new DomainError("invalid_path", `No es una carpeta: ${parentDir}`);
    const path = join(parentDir, repo.split("/")[1]!);
    if (existsSync(join(path, ".git"))) return { path };
    if (existsSync(path)) throw new DomainError("invalid_path", `Ya existe ${path} y no es un repo git`);
    const r = this.run(["gh", "repo", "clone", repo, path]);
    if (!r.ok) throw new DomainError("unavailable", `No pude clonar ${repo}: ${firstLine(r.err)}`);
    return { path };
  }
}

const firstLine = (s: string) => s.trim().split("\n")[0] ?? "";

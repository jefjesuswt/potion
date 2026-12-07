import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { DomainError } from "../shared/domain-error.ts";
import { runCommand, type RunCommand } from "../shared/run-command.ts";
import { gitDirs, isLinkedWorktree } from "./git-dirs.ts";

export type ChangedFile = { path: string; status: string; added: number; removed: number };
/** `worktree`: la carpeta es un worktree enlazado (git-dir distinto del común), p. ej. el de una tarjeta. */
export type WorkspaceChanges = { projectDir: string; isGit: boolean; branch: string | null; worktree: boolean; files: ChangedFile[] };

/** Lo que una sesión ha cambiado en su carpeta, según git: rama, archivos con +/− y el diff de cada uno. */
export class GitChanges {
  constructor(private readonly run: RunCommand = runCommand) {}

  changes(projectDir: string): WorkspaceChanges {
    const top = this.git(projectDir, ["rev-parse", "--show-toplevel"]);
    if (!top.ok) return { projectDir, isGit: false, branch: null, worktree: false, files: [] };
    const branch = this.git(projectDir, ["rev-parse", "--abbrev-ref", "HEAD"]);
    const worktree = isLinkedWorktree(gitDirs(projectDir, this.run));
    // Con -z los nombres raros (espacios, comillas) llegan tal cual.
    const status = this.git(projectDir, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "."]);
    const numstat = this.git(projectDir, ["diff", "--numstat", "-z", "HEAD", "--", "."]);
    const counts = parseNumstat(numstat.ok ? numstat.out : "");
    const files = parseStatus(status.ok ? status.out : "").map((f) => ({
      ...f,
      // Un archivo nuevo sin seguimiento no sale en el diff: sus líneas cuentan todas como añadidas.
      ...(counts.get(f.path) ?? { added: f.status === "??" ? lineCount(join(projectDir, f.path)) : 0, removed: 0 }),
    }));
    return { projectDir, isGit: true, branch: branch.ok ? branch.out.trim() : null, worktree, files };
  }

  /**
   * El commit contra el que se revisa una rama: la merge-base de HEAD con origin/main (fetch previo;
   * el main local puede seguir en la base vieja tras rebasar y arrastraría otras PRs ya fusionadas).
   * Si no hay remoto, la rama del worktree principal, `origin/HEAD`, `main` o `master`. Null si no hay.
   */
  reviewBase(projectDir: string): string | null {
    // Traer el remoto: si falla (sin remoto, sin red), se sigue con lo local.
    this.git(projectDir, ["fetch", "--quiet", "origin"]);
    const current = this.git(projectDir, ["symbolic-ref", "--quiet", "--short", "HEAD"]).out.trim();
    for (const ref of this.baseCandidates(projectDir)) {
      if (!ref || ref === current) continue;
      if (!this.git(projectDir, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]).ok) continue;
      const base = this.git(projectDir, ["merge-base", ref, "HEAD"]);
      if (base.ok && base.out.trim()) return base.out.trim();
    }
    return null;
  }

  /** Rutas cambiadas entre un commit y el árbol de trabajo (commits de la rama y cambios sin commit). */
  filesFrom(projectDir: string, revision: string): string[] {
    const r = this.git(projectDir, ["diff", "--name-only", revision, "--", "."]);
    if (!r.ok) return [];
    return r.out
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }

  /** Diff del árbol de trabajo —commits de la rama y cambios sin commit— frente a un commit. */
  diffFrom(projectDir: string, revision: string): string {
    const r = this.git(projectDir, ["diff", revision, "--", "."]);
    return r.ok ? r.out : "";
  }

  private baseCandidates(projectDir: string): string[] {
    const main = this.mainWorktreeBranch(projectDir);
    // El remoto primero: tras rebasar, el main local sigue en la base vieja.
    return [...new Set([main ? `origin/${main}` : null, "origin/HEAD", "origin/main", "origin/master", main, "main", "master"].filter((r): r is string => !!r))];
  }

  /** La rama del worktree principal (el primero de `git worktree list`). */
  private mainWorktreeBranch(projectDir: string): string | null {
    const r = this.git(projectDir, ["worktree", "list", "--porcelain"]);
    if (!r.ok) return null;
    for (const line of r.out.split("\n")) {
      if (line.startsWith("branch refs/heads/")) return line.slice("branch refs/heads/".length);
      if (line === "") break;
    }
    return null;
  }

  /** Diff unificado de un archivo frente a HEAD (o entero, si es nuevo y git aún no lo conoce). */
  diff(projectDir: string, path: string): string {
    const abs = resolve(projectDir, path);
    const rel = relative(projectDir, abs);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new DomainError("invalid_path", `Outside the project: ${path}`);
    const tracked = this.git(projectDir, ["ls-files", "--error-unmatch", "--", rel]).ok;
    if (tracked) {
      const r = this.git(projectDir, ["diff", "HEAD", "--", rel]);
      return r.ok ? r.out : "";
    }
    if (!existsSync(abs)) return "";
    // Archivo nuevo sin seguimiento: --no-index sale con 1 cuando hay diferencias, que es lo normal.
    return this.run(["git", "-C", projectDir, "diff", "--no-index", "--", "/dev/null", rel]).out;
  }

  private git(cwd: string, args: string[]) {
    return this.run(["git", "-C", cwd, ...args]);
  }
}

/** `git status --porcelain -z`: "XY ruta\0" (con renombres: "R  nueva\0vieja\0"). */
export function parseStatus(out: string): { path: string; status: string }[] {
  const parts = out.split("\0").filter(Boolean);
  const files: { path: string; status: string }[] = [];
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!;
    const xy = entry.slice(0, 2);
    files.push({ path: entry.slice(3), status: xy.trim() || "M" });
    if (xy.includes("R") || xy.includes("C")) i++; // la ruta vieja viene a continuación
  }
  return files;
}

/** `git diff --numstat -z`: "añadidas\teliminadas\truta\0" ("-" en binarios). */
export function parseNumstat(out: string): Map<string, { added: number; removed: number }> {
  const m = new Map<string, { added: number; removed: number }>();
  const parts = out.split("\0").filter(Boolean);
  for (let i = 0; i < parts.length; i++) {
    const [a, r, p] = parts[i]!.split("\t");
    let path = p ?? "";
    if (path === "") {
      // Renombre: "añadidas\teliminadas\t\0vieja\0nueva\0". Cuenta la ruta nueva.
      path = parts[i + 2] ?? "";
      i += 2;
    }
    m.set(path, { added: Number(a) || 0, removed: Number(r) || 0 });
  }
  return m;
}


const MAX_COUNTED_BYTES = 2_000_000;

/** Líneas de un archivo de texto (0 si es binario, enorme o ilegible). */
function lineCount(path: string): number {
  try {
    if (statSync(path).size > MAX_COUNTED_BYTES) return 0;
    const text = readFileSync(path);
    if (text.includes(0)) return 0; // binario
    const s = text.toString("utf8");
    return s.length === 0 ? 0 : s.split("\n").length - (s.endsWith("\n") ? 1 : 0);
  } catch {
    return 0;
  }
}

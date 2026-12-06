import { dirname, join, resolve } from "node:path";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

/** Plazo para `git rev-parse`: si git se cuelga, no se bloquea la subida. */
const GIT_TIMEOUT_MS = 5_000;

/**
 * `<worktree>/.potion/attachments/` queda dentro de un repo git: si `.potion/` no está ignorado,
 * un `git add -A` del agente metería la captura en el PR (hueco 4 del PASS de Gum en f958fcf5).
 * Se añade al `info/exclude` del **common dir** (local, no toca el repo) y se cubre con test.
 *
 * Ojo: en un worktree, `<repo>/.git` es un archivo (`gitdir:`) que apunta al gitdir del
 * worktree (`<common>/.git/worktrees/<id>`), pero git lee `info/exclude` del
 * `$GIT_COMMON_DIR` (`<common>/.git`), no del gitdir del worktree: escribir en
 * `.git/worktrees/<id>/info/exclude` no ignora nada. El common dir lo dice
 * `git rev-parse --git-common-dir`; sin git o fuera de un repo se deduce de `.git`
 * (archivo `commondir`, o recorte de `/worktrees/<id>`).
 */
export function ensureGitExclude(projectDir: string): void {
  const excludeFile = gitExcludeFile(projectDir);
  if (!excludeFile) return;
  try {
    mkdirSync(dirname(excludeFile), { recursive: true });
    const line = ".potion/attachments/";
    const current = existsSync(excludeFile) ? readFileSync(excludeFile, "utf8") : "";
    if (current.split("\n").some((l) => l.trim() === line || l.trim() === ".potion/" || l.trim() === "/.potion/")) return;
    const sep = current && !current.endsWith("\n") ? "\n" : "";
    writeFileSync(excludeFile, `${current}${sep}${line}\n`);
  } catch {
    // No bloquea la subida: el agente sigue recibiendo la ruta absoluta.
  }
}

/** `info/exclude` que git lee para `projectDir`, o null si no es un repo. */
export function gitExcludeFile(projectDir: string): string | null {
  const common = gitCommonDir(projectDir);
  return common ? join(common, "info", "exclude") : null;
}

/** Common dir del repo de `projectDir` (donde git lee `info/exclude`), o null si no es un repo. */
export function gitCommonDir(projectDir: string): string | null {
  const fromGit = revParseCommonDir(projectDir);
  if (fromGit) return fromGit;
  // Sin git o fuera de un repo según git: se deduce de `.git` (test y git viejo).
  return inferCommonDir(projectDir);
}

/** `git rev-parse --git-common-dir` con cwd `projectDir`; null si falla o no es un repo. */
function revParseCommonDir(projectDir: string): string | null {
  try {
    if (!existsSync(projectDir)) return null;
    const p = Bun.spawnSync(["git", "rev-parse", "--git-common-dir"], { cwd: projectDir, stdout: "pipe", stderr: "ignore", timeout: GIT_TIMEOUT_MS });
    if (p.exitCode !== 0) return null;
    const out = p.stdout.toString().trim();
    if (!out) return null;
    return resolve(projectDir, out);
  } catch {
    return null;
  }
}

function inferCommonDir(projectDir: string): string | null {
  try {
    const dotGit = join(projectDir, ".git");
    if (!existsSync(dotGit)) return null;
    if (statSync(dotGit).isDirectory()) return dotGit;
    // Worktree o submódulo: `.git` es un archivo con `gitdir: <ruta>`.
    const content = readFileSync(dotGit, "utf8");
    const m = /^gitdir:\s*(.+)\s*$/.exec(content.trim());
    if (!m) return null;
    const gitdir = resolve(projectDir, m[1]!);
    // El gitdir del worktree guarda el common dir en el archivo `commondir`.
    try {
      const target = readFileSync(join(gitdir, "commondir"), "utf8").trim();
      if (target) return resolve(gitdir, target);
    } catch {
      // Sin archivo `commondir` (git viejo): recorta `/worktrees/<id>`.
    }
    const wt = /^(.*)\/worktrees\/[^/]+$/.exec(gitdir.replace(/\\/g, "/"));
    if (wt?.[1]) return resolve(wt[1]!);
    // Submódulo u otro layout: el gitdir es su propio common dir.
    return gitdir;
  } catch {
    return null;
  }
}

import { dirname, join, resolve } from "node:path";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

/**
 * `<worktree>/.potion/attachments/` queda dentro de un repo git: si `.potion/` no está ignorado,
 * un `git add -A` del agente metería la captura en el PR (hueco 4 del PASS de Gum en f958fcf5).
 * Se añade a `.git/info/exclude` (local, no toca el repo) y se cubre con test.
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

function gitExcludeFile(projectDir: string): string | null {
  try {
    const dotGit = join(projectDir, ".git");
    if (!existsSync(dotGit)) return null;
    const st = statSync(dotGit);
    if (st.isDirectory()) return join(dotGit, "info", "exclude");
    // Worktree: `.git` es un archivo con `gitdir: <ruta>`.
    const content = readFileSync(dotGit, "utf8");
    const m = /^gitdir:\s*(.+)\s*$/.exec(content.trim());
    if (!m) return null;
    return join(resolve(projectDir, m[1]!), "info", "exclude");
  } catch {
    return null;
  }
}

import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import { gitExcludeFile } from "../attachments/attachment-git.ts";

/**
 * Enlaza los `node_modules` del repo en el worktree nuevo: 0 disco extra (el hub trae
 * binarios pesados por plataforma) y `typecheck`/`tests` funcionan sin pasos manuales.
 * El enlace se excluye de git (common `info/exclude`, local al repo): un `git add -A`
 * no lo commitea. Si no se puede, no rompe nada: el gate lo dirá con una línea clara.
 */
export function ensureDepsLinked(repoDir: string, workDir: string): void {
  for (const dir of jsPackageDirs(repoDir)) {
    const from = join(repoDir, dir, "node_modules");
    const to = join(workDir, dir, "node_modules");
    try {
      if (!existsSync(from) || existsSync(to)) continue;
      symlinkSync(from, to);
    } catch {
      continue;
    }
    excludeFromGit(workDir, dir ? `/${dir}/node_modules` : "/node_modules");
  }
}

/** Carpetas con `package.json`, raíz incluida: la raíz (`node_modules` propio) es lo habitual fuera de Potion. */
function jsPackageDirs(repoDir: string): string[] {
  const dirs: string[] = [];
  try {
    if (existsSync(join(repoDir, "package.json"))) dirs.push("");
    for (const e of readdirSync(repoDir, { withFileTypes: true })) {
      if (e.isDirectory() && existsSync(join(repoDir, e.name, "package.json"))) dirs.push(e.name);
    }
  } catch {
    // Mejor esfuerzo: sin lista no hay enlaces.
  }
  return dirs;
}

/** Añade el patrón al `info/exclude` que git lee para `workDir` (idempotente, mejor esfuerzo). */
function excludeFromGit(workDir: string, pattern: string): void {
  try {
    const file = gitExcludeFile(workDir);
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    const lines = current.split("\n").map((l) => l.trim());
    // `hub/node_modules` (vuelta anterior, sin barra inicial) equivale al patrón anclado.
    if (lines.includes(pattern) || lines.includes(pattern.replace(/^\//, ""))) return;
    const sep = current && !current.endsWith("\n") ? "\n" : "";
    appendFileSync(file, `${sep}${pattern}\n`);
  } catch {
    // No bloquea la creación: el gate avisa si las deps faltan.
  }
}

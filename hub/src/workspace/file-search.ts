import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { DomainError } from "../shared/domain-error.ts";

const SKIP = new Set([".git", "node_modules", "build", ".gradle", ".idea", "dist", ".potion"]);
const MAX_WALK = 20_000;

/**
 * Archivos y carpetas de un proyecto para referenciarlos con @ (chat y comentarios). Con git, los que git ve
 * (sin lo ignorado); sin git, un recorrido que se salta build y dependencias. Rutas relativas, con "/".
 */
export class FileSearch {
  search(dir: string, query = "", limit = 30): string[] {
    const root = resolve(dir);
    if (!existsSync(root) || !statSync(root).isDirectory()) throw new DomainError("invalid_path", `Not a folder: ${root}`);
    return rank(withFolders(gitFiles(root) ?? walk(root)), query).slice(0, limit);
  }
}

function gitFiles(root: string): string[] | null {
  const r = Bun.spawnSync(["git", "ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, stdout: "pipe", stderr: "pipe" });
  if (r.exitCode !== 0) return null;
  return r.stdout.toString().split("\n").filter(Boolean);
}

function walk(root: string): string[] {
  const out: string[] = [];
  const stack = [root];
  while (stack.length && out.length < MAX_WALK) {
    const dir = stack.pop()!;
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      continue; // sin permiso
    }
    for (const name of names) {
      if (SKIP.has(name)) continue;
      const p = join(dir, name);
      try {
        if (statSync(p).isDirectory()) stack.push(p);
        else out.push(relative(root, p).replaceAll("\\", "/"));
      } catch {
        // enlace roto
      }
    }
  }
  return out;
}

/** Los archivos y sus carpetas (terminadas en "/"), para poder mencionar una carpeta entera. */
export function withFolders(files: string[]): string[] {
  const folders = new Set<string>();
  for (const f of files) for (let i = f.indexOf("/"); i > 0; i = f.indexOf("/", i + 1)) folders.add(f.slice(0, i + 1));
  return [...folders, ...files];
}

/** Primero los que el nombre empieza por la búsqueda, luego los que la contienen en el nombre, luego en la ruta. */
export function rank(files: string[], query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...files].sort((a, b) => a.length - b.length || a.localeCompare(b));
  const score = (f: string) => {
    const path = f.toLowerCase().replace(/\/$/, "");
    const name = path.slice(path.lastIndexOf("/") + 1);
    return name.startsWith(q) ? 0 : name.includes(q) ? 1 : path.includes(q) ? 2 : -1;
  };
  return files
    .map((f) => ({ f, s: score(f) }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.f.length - b.f.length || a.f.localeCompare(b.f))
    .map((x) => x.f);
}

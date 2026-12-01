import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { DomainError } from "../shared/domain-error.ts";

export type FolderEntry = { name: string; path: string; isGit: boolean };
export type FolderListing = { path: string; parent: string | null; home: string; entries: FolderEntry[] };

const MAX_RECENT_DIRS = 50;

/**
 * Lista las carpetas de un directorio del equipo del hub, para elegir el entorno de una sesión
 * desde la app (como el diálogo de "guardar" de GTK). Solo carpetas: los archivos no se eligen aquí.
 */
export class FolderBrowser {
  private readonly visited: string[] = [];

  constructor(private readonly home: string = homedir()) {}

  list(path?: string, showHidden = false): FolderListing {
    const dir = resolve(path?.trim() || this.home);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new DomainError("invalid_path", `Not a folder: ${dir}`);
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      throw new DomainError("invalid_path", `No permission to read ${dir}`);
    }
    this.remember(dir);
    const entries = names
      .filter((n) => showHidden || !n.startsWith("."))
      .map((name) => ({ name, path: join(dir, name) }))
      .filter((e) => isDir(e.path))
      .map((e) => ({ ...e, isGit: existsSync(join(e.path, ".git")) }))
      .sort((a, b) => a.name.localeCompare(b.name, "es", { sensitivity: "base" }));
    return { path: dir, parent: dir === "/" ? null : dirname(dir), home: this.home, entries };
  }

  /** Carpetas exploradas recientemente (más reciente primero, sin repetir). */
  recent(): string[] {
    return [...this.visited];
  }

  private remember(dir: string): void {
    const idx = this.visited.indexOf(dir);
    if (idx >= 0) this.visited.splice(idx, 1);
    this.visited.unshift(dir);
    if (this.visited.length > MAX_RECENT_DIRS) this.visited.length = MAX_RECENT_DIRS;
  }
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false; // enlace roto o sin permiso
  }
}

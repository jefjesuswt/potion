import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Artifact } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";

const MANIFEST = "artifact.json";
/** ponytail: tope por versión para que un agente no copie un repo entero; subir si hace falta. */
const MAX_VERSION_BYTES = 20 * 1024 * 1024;

export type PublishInput = { projectDir: string; name: string; title?: string; entry: string; assets: string[]; sessionId: string | null };

/** Carpeta de artefactos del proyecto: `<project>/.potion/artifacts/<name>/v<N>/`. */
export const artifactsDir = (projectDir: string) => join(projectDir, ".potion", "artifacts");

/**
 * Artefactos web versionados de un proyecto. Cada publicación copia la entrada y sus recursos a una
 * carpeta nueva `v<N>`: las versiones viejas no cambian, así que un enlace a una versión siempre muestra lo mismo.
 */
export class ArtifactStore {
  constructor(private readonly now: () => number = Date.now) {}

  list(projectDir: string): Artifact[] {
    const root = artifactsDir(projectDir);
    if (!existsSync(root)) return [];
    return readdirSync(root)
      .flatMap((name) => this.find(projectDir, name) ?? [])
      .sort((a, b) => (b.versions.at(-1)?.createdAt ?? 0) - (a.versions.at(-1)?.createdAt ?? 0));
  }

  find(projectDir: string, name: string): Artifact | null {
    const file = join(artifactsDir(projectDir), name, MANIFEST);
    if (!existsSync(file)) return null;
    return { ...(JSON.parse(readFileSync(file, "utf8")) as Omit<Artifact, "projectDir">), projectDir };
  }

  get(projectDir: string, name: string): Artifact {
    const a = this.find(projectDir, name);
    if (!a) throw new DomainError("not_found", `Artifact "${name}" not found.`);
    return a;
  }

  /** Carpeta de una versión ya publicada. */
  versionDir(projectDir: string, name: string, version: number): string {
    const a = this.get(projectDir, name);
    if (!a.versions.some((v) => v.version === version)) throw new DomainError("not_found", `Artifact "${name}" has no v${version}.`);
    return join(artifactsDir(projectDir), name, `v${version}`);
  }

  publish(input: PublishInput): Artifact {
    const entry = this.inside(input.projectDir, input.entry);
    if (!existsSync(entry) || !statSync(entry).isFile()) throw new DomainError("invalid_path", `Entry file not found: ${input.entry}`);
    const base = dirname(entry);
    // Los recursos van relativos a la carpeta de la entrada, como los pide el HTML (`./app.js`, `img/logo.png`).
    const assets = input.assets.map((a) => {
      const abs = resolve(base, a);
      const rel = relative(base, abs);
      if (rel.startsWith("..") || isAbsolute(rel)) throw new DomainError("invalid_path", `Asset must be inside the entry's folder: ${a}`);
      if (!existsSync(abs)) throw new DomainError("invalid_path", `Asset not found: ${a}`);
      return { abs, rel };
    });
    const size = [entry, ...assets.map((a) => a.abs)].reduce((n, p) => n + bytes(p), 0);
    if (size > MAX_VERSION_BYTES) throw new DomainError("invalid", `Artifact is too big (${Math.round(size / 1e6)} MB, max ${MAX_VERSION_BYTES / 1e6} MB).`);

    const prev = this.find(input.projectDir, input.name);
    const version = (prev?.latest ?? 0) + 1;
    const dir = join(artifactsDir(input.projectDir), input.name, `v${version}`);
    mkdirSync(dir, { recursive: true });
    cpSync(entry, join(dir, basename(entry)));
    for (const a of assets) cpSync(a.abs, join(dir, a.rel), { recursive: true });

    const artifact: Artifact = {
      projectDir: input.projectDir,
      name: input.name,
      title: input.title ?? prev?.title ?? input.name,
      entry: basename(entry),
      latest: version,
      versions: [...(prev?.versions ?? []), { version, createdAt: this.now(), sessionId: input.sessionId }],
    };
    const { projectDir: _omit, ...manifest } = artifact;
    writeFileSync(join(artifactsDir(input.projectDir), input.name, MANIFEST), JSON.stringify(manifest, null, 2));
    return artifact;
  }

  /** Una ruta del agente (relativa al proyecto o absoluta), que no puede salir del proyecto. */
  private inside(projectDir: string, p: string): string {
    const abs = resolve(projectDir, p);
    const rel = relative(resolve(projectDir), abs);
    if (rel.startsWith("..") || isAbsolute(rel)) throw new DomainError("invalid_path", `Path must be inside the project: ${p}`);
    return abs;
  }
}

function bytes(path: string): number {
  const st = statSync(path);
  if (!st.isDirectory()) return st.size;
  return readdirSync(path).reduce((n, f) => n + bytes(join(path, f)), 0);
}

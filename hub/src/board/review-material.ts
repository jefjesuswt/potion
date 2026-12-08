import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, extname, join } from "node:path";
import type { Card } from "../protocol/index.ts";
import type { GitChanges } from "../workspace/git-changes.ts";

/** Lo que el material necesita de git: la lista de cambios y el diff de cada archivo. */
export type ChangesSource = Pick<GitChanges, "changes" | "diff"> & {
  /** Commit base del trabajo (merge-base con origin/main tras fetch; ver GitChanges.reviewBase). Sin esto, se compara con HEAD. */
  reviewBase?: (projectDir: string) => string | null;
  /** Diff del árbol de trabajo frente a un commit. */
  diffFrom?: (projectDir: string, revision: string) => string;
  /** Rutas cambiadas entre un commit y el árbol de trabajo. */
  filesFrom?: (projectDir: string, revision: string) => string[];
};

// `.diff` y `.patch` son texto: el revisor necesita leerlos, no solo saber que existen.
const TEXT = new Set([".log", ".txt", ".xml", ".json", ".md", ".tsv", ".csv", ".diff", ".patch"]);
const DIFF_MAX = 100_000;
const EVIDENCE_MAX = 6_000;

// Los lockfiles no se revisan: solo ruido (p. ej. `web/bun.lock` tapaba `hub.ts` en la 8f354c29).
const LOCKFILES = new Set(["bun.lock", "package-lock.json", "Cargo.lock", "yarn.lock", "pnpm-lock.yaml"]);
// Generados con ruta conocida aunque la cabecera no los marque (p. ej. la web UI, decisión 0054).
const GENERATED_EXACT = new Set(["web/src/protocol/gen.ts"]);
const GENERATED_PREFIX = "web/src/protocol/gen/";

/**
 * El material de una revisión, dentro del prompt: el diff del autor y el contenido de la evidencia que
 * es texto (de capturas y videos, nombre y tamaño). El revisor de opencode corre sin nadie que conteste
 * permisos, y cualquier comando o lectura que su agente no permita corta el turno sin respuesta: con todo
 * aquí no necesita herramientas.
 */
export function reviewMaterial(card: Card, projectDir: string, git: ChangesSource): string {
  return [
    featureMapOf(card, projectDir),
    `## Cambios del autor (git, en ${projectDir})\n${diffOf(projectDir, git)}`,
    `## Evidencia\n${evidenceOf(card)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** El feature map de la tarjeta: en la carpeta del autor o, si aún no está en su rama, en la del proyecto. */
function featureMapOf(card: Card, projectDir: string): string {
  if (!card.feature) return "";
  const rel = join("docs", "features", `${card.feature}.md`);
  const found = [projectDir, card.projectDir].map((dir) => join(dir, rel)).find((p) => existsSync(p));
  return found ? `## Feature map (${rel})\n${clip(readFileSync(found, "utf8"), EVIDENCE_MAX)}` : `## Feature map\n(${rel} no existe)`;
}

function diffOf(projectDir: string, git: ChangesSource): string {
  const changes = git.changes(projectDir);
  if (!changes.isGit) return "(la carpeta no es un repo git)";
  // La evidencia vive en .potion/: no es parte del cambio.
  // El harness.json sí: si el autor toca sus gates, el revisor tiene que verlo.
  const keep = (path: string) => !path.startsWith(".potion/") || path === ".potion/harness.json";
  const base = git.reviewBase?.(projectDir) ?? null;
  if (base && git.diffFrom) {
    // Frente a la merge-base con origin/main: solo los commits de la rama y lo que aún no tiene commit.
    const parts = [git.diffFrom(projectDir, base)];
    // Un archivo nuevo que git aún no sigue no sale en `git diff <base>`.
    for (const f of changes.files.filter((f) => f.status === "??" && keep(f.path))) parts.push(git.diff(projectDir, f.path));
    const text = parts.filter((p) => p.trim()).join("\n");
    if (!text) return "(sin cambios frente a la base)";
    return withFileList(
      omitSections(text, projectDir),
      () => git.filesFrom?.(projectDir, base) ?? changes.files.map((f) => f.path),
    );
  }
  // Sin base conocida (repo sin rama principal, o fuente de git de un test): frente a HEAD.
  const files = changes.files.filter((f) => keep(f.path));
  if (files.length === 0) return "(sin cambios sin confirmar frente a HEAD)";
  return withFileList(
    files.map((f) => omitFile(f.path, projectDir, git.diff(projectDir, f.path))).join("\n"),
    () => files.map((f) => f.path),
  );
}

/** Lockfiles y generados fuera del diff: una línea `ruta (+N −M, omitido: …)` en vez del contenido. */
function omitFile(path: string, projectDir: string, diff: string): string {
  const reason = omitReason(path, projectDir);
  if (!reason) return diff;
  const { added, removed } = countDiff(diff);
  // Con salto final: en un diff combinado la sección siguiente empieza con `diff --git`.
  return `${path} (+${added} −${removed}, omitido: ${reason})\n`;
}

/** Lo mismo para un diff combinado (`git diff <base>`): sustituye cada sección omitible por su línea. */
function omitSections(text: string, projectDir: string): string {
  return text
    .split(/(?=^diff --git )/m)
    .map((section) => {
      const first = section.split("\n", 1)[0] ?? "";
      const m = first.match(/^diff --git a\/(.*?) b\/(.*)$/);
      if (!m) return section;
      return omitFile(m[2]!, projectDir, section);
    })
    .join("");
}

function omitReason(path: string, projectDir: string): "lockfile" | "generado" | null {
  if (LOCKFILES.has(basename(path))) return "lockfile";
  if (GENERATED_EXACT.has(path) || path.startsWith(GENERATED_PREFIX)) return "generado";
  if (isGeneratedHeader(join(projectDir, path))) return "generado";
  return null;
}

/**
 * Marca de generado en la cabecera: solo vale en líneas de comentario (`//`, `#`, `*`, …).
 * Así el generador (p. ej. `gen-protocol.ts`, que lleva el "Code generated ... DO NOT EDIT"
 * dentro de un string de su plantilla) no se confunde con lo generado.
 */
function isGeneratedHeader(absPath: string): boolean {
  let head: string;
  try {
    head = readFileSync(absPath, "utf8").slice(0, 2_000);
  } catch {
    return false;
  }
  return head
    .split("\n")
    .slice(0, 10)
    .some((line) => {
      const comment = line.match(/^\s*(?:\/\/|#|\*|\/\*+|<!--|--)\s?(.*)$/)?.[1];
      if (comment === undefined) return false;
      return /@generated|auto-generated|code generated|do not edit|do not modify/i.test(comment);
    });
}

function countDiff(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) added++;
    else if (line.startsWith("-") && !line.startsWith("---")) removed++;
  }
  return { added, removed };
}

/**
 * Si el diff sigue siendo enorme, no truncarlo en silencio: listar los archivos y avisar de que
 * solo van principio y final, para que el revisor pida el resto en vez de juzgar a ciegas.
 */
function withFileList(text: string, names: () => string[]): string {
  if (text.length <= DIFF_MAX) return text;
  const list = [...new Set(names())].sort((a, b) => a.localeCompare(b)).map((n) => `- ${n}`).join("\n");
  return `(aviso: el diff completo tiene ${text.length} caracteres y supera el límite de ${DIFF_MAX}; archivos cambiados:\n${list}\nSe muestran principio y final)\n\n${clip(text, DIFF_MAX)}`;
}

function evidenceOf(card: Card): string {
  if (card.evidence.length === 0) return "(ninguna)";
  return card.evidence
    .map((e) => {
      const head = `### ${e.id} [${e.kind}] ${e.path}`;
      let size: number;
      try {
        size = statSync(e.path).size;
      } catch {
        return `${head}\n(no se encuentra el archivo)`;
      }
      if (!TEXT.has(extname(e.path).toLowerCase())) return `${head}\n(${e.kind}, ${Math.round(size / 1024)} KB: no se incluye el contenido)`;
      return `${head}\n\`\`\`\n${clip(readFileSync(e.path, "utf8"), EVIDENCE_MAX)}\n\`\`\``;
    })
    .join("\n\n");
}

/** Principio y final: en un log o un test, el resumen suele estar al final. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max / 2)}\n… (${text.length - max} caracteres omitidos) …\n${text.slice(-max / 2)}`;
}

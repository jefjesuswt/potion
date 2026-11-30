import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { Card } from "../protocol/index.ts";
import type { GitChanges } from "../workspace/git-changes.ts";

/** Lo que el material necesita de git: la lista de cambios y el diff de cada archivo. */
export type ChangesSource = Pick<GitChanges, "changes" | "diff">;

const TEXT = new Set([".log", ".txt", ".xml", ".json", ".md", ".tsv", ".csv"]);
const DIFF_MAX = 30_000;
const EVIDENCE_MAX = 6_000;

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
  const files = changes.files.filter((f) => !f.path.startsWith(".potion/") || f.path === ".potion/harness.json");
  if (files.length === 0) return "(sin cambios sin confirmar frente a HEAD)";
  // ponytail: frente a HEAD; si el autor ya hizo commit en su rama, habría que comparar con la base.
  return clip(files.map((f) => git.diff(projectDir, f.path)).join("\n"), DIFF_MAX);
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

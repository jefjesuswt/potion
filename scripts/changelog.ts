// CHANGELOG.md (formato Keep a Changelog): cada PR que cambia código de producto añade su línea en
// "## [Unreleased]". `invariants` lo comprueba frente a main; release.ts moverá Unreleased a la versión.
import type { Problem } from "./invariants.ts";

export const CHANGELOG = "CHANGELOG.md";

/** Las entradas (líneas "- ...") bajo "## [Unreleased]", hasta la siguiente sección de versión. */
export function unreleasedEntries(changelog: string): string[] {
  const start = /^## \[Unreleased\]\s*$/m.exec(changelog);
  if (!start) return [];
  const rest = changelog.slice(start.index + start[0].length);
  const next = /^## \[/m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).split("\n").filter((l) => /^\s*- \S/.test(l));
}

/**
 * Si la rama cambia código de producto, CHANGELOG.md debe cambiar también y tener entradas en Unreleased.
 * `sourceChanged`: archivos de código (no tests ni docs) cambiados frente a main.
 */
export function checkChangelog(sourceChanged: string[], changelogChanged: boolean, changelog: string | null): Problem[] {
  if (changelog === null) return [{ rule: "changelog", message: `${CHANGELOG} is missing.` }];
  if (!/^## \[Unreleased\]\s*$/m.test(changelog)) {
    return [{ rule: "changelog", message: `${CHANGELOG} has no "## [Unreleased]" section.` }];
  }
  if (!sourceChanged.length || changelogChanged) return [];
  return [
    {
      rule: "changelog",
      message: `Code changed (${sourceChanged.slice(0, 3).join(", ")}${sourceChanged.length > 3 ? "…" : ""}) but ${CHANGELOG} didn't. Add a line under "## [Unreleased]" (### Added / Changed / Fixed) saying what changes for the user.`,
    },
  ];
}

const UNRELEASED = /^## \[Unreleased\][ \t]*$/m;

/** Pasa lo de "Unreleased" a "## [version] - fecha" y deja un "Unreleased" vacío encima. */
export function releaseChangelog(changelog: string, version: string, date: string): string {
  const start = UNRELEASED.exec(changelog);
  if (!start) throw new Error(`${CHANGELOG} has no "## [Unreleased]" section.`);
  if (new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\]`, "m").test(changelog)) {
    throw new Error(`${CHANGELOG} already has a section for ${version}.`);
  }
  if (!unreleasedEntries(changelog).length) throw new Error(`"## [Unreleased]" has no entries to release.`);
  const head = changelog.slice(0, start.index);
  const rest = changelog.slice(start.index + start[0].length);
  return `${head}## [Unreleased]\n\n## [${version}] - ${date}${rest}`;
}

/** El cuerpo de la sección de una versión (las notas del release), sin su título. */
export function releaseNotes(changelog: string, version: string): string {
  const start = new RegExp(`^## \\[${version.replaceAll(".", "\\.")}\\][^\\n]*$`, "m").exec(changelog);
  if (!start) throw new Error(`${CHANGELOG} has no section for ${version}. Run: bun scripts/release.ts prepare`);
  const rest = changelog.slice(start.index + start[0].length);
  const next = /^## \[/m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

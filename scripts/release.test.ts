import { describe, expect, test } from "bun:test";
import { checkChangelog, releaseChangelog, releaseNotes, unreleasedEntries } from "./changelog.ts";
import { packageName } from "./release.ts";

const LOG = `# Changelog

Intro.

## [Unreleased]

Primera versión.

### Added
- Una cosa.

### Fixed
- Un arreglo.

## [0.0.9] - 2026-01-01

### Added
- Algo viejo.
`;

describe("release del CHANGELOG", () => {
  test("mueve Unreleased a la versión y deja Unreleased vacío", () => {
    const out = releaseChangelog(LOG, "0.1.0", "2026-11-29");
    expect(out).toContain("## [Unreleased]\n\n## [0.1.0] - 2026-11-29\n\nPrimera versión.");
    expect(unreleasedEntries(out)).toEqual([]);
    expect(out).toContain("## [0.0.9] - 2026-01-01");
    // Sigue cumpliendo el invariante (hay sección Unreleased).
    expect(checkChangelog([], false, out)).toEqual([]);
  });

  test("las notas son solo la sección de esa versión", () => {
    const notes = releaseNotes(releaseChangelog(LOG, "0.1.0", "2026-11-29"), "0.1.0");
    expect(notes.startsWith("Primera versión.")).toBe(true);
    expect(notes).toContain("- Un arreglo.");
    expect(notes).not.toContain("Algo viejo");
  });

  test("no repite una versión ni publica un Unreleased vacío", () => {
    expect(() => releaseChangelog(LOG, "0.0.9", "2026-11-29")).toThrow("already has");
    const released = releaseChangelog(LOG, "0.1.0", "2026-11-29");
    expect(() => releaseChangelog(released, "0.1.1", "2026-11-30")).toThrow("no entries");
    expect(() => releaseNotes(LOG, "0.2.0")).toThrow("no section");
  });

  test("nombre del paquete", () => {
    expect(packageName("0.1.0", "linux", "x64")).toBe("potion-0.1.0-linux-x86_64");
    expect(packageName("1.2.3", "linux", "arm64")).toBe("potion-1.2.3-linux-aarch64");
  });
});

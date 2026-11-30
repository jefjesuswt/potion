import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { checkChangelog, unreleasedEntries } from "./changelog.ts";
import { checkVersionSync, readVersion, setVersion, versionCode } from "./version.ts";

const FILES: Record<string, string> = {
  "hub/package.json": '{\n  "name": "hub",\n  "version": "1.0.0",\n  "private": true\n}\n',
  "gpui/Cargo.toml": '[package]\nname = "potion-gpui"\nversion = "0.1.0"\n',
  "gpui/Cargo.lock": '[[package]]\nname = "other"\nversion = "9.9.9"\n\n[[package]]\nname = "potion-gpui"\nversion = "0.1.0"\n',
  "app/androidApp/build.gradle.kts": '    defaultConfig {\n        versionCode = 1\n        versionName = "1.0.0"\n    }\n',
  "app/desktopApp/build.gradle.kts": '        nativeDistributions {\n            packageVersion = "1.0.0"\n        }\n',
};

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), "potion-version-"));
  for (const [path, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  writeFileSync(join(root, "VERSION"), "0.1.0\n");
  return root;
}

const reader = (root: string) => (path: string) => readFileSync(join(root, path), "utf8");

describe("version", () => {
  test("versionCode grows with semver", () => {
    expect(versionCode("0.1.0")).toBe("100");
    expect(versionCode("1.2.3")).toBe("10203");
    expect(Number(versionCode("0.10.0"))).toBeGreaterThan(Number(versionCode("0.9.9")));
    expect(() => versionCode("1.0")).toThrow("semver");
  });

  test("detects every piece that doesn't match VERSION and says how to fix it", () => {
    const root = repo();
    const problems = checkVersionSync("0.1.0", reader(root));
    expect(problems.map((p) => p.message.split(" doesn't")[0])).toEqual([
      "hub/package.json",
      "app/androidApp/build.gradle.kts",
      "app/androidApp/build.gradle.kts",
      "app/desktopApp/build.gradle.kts",
    ]);
    expect(problems[0]!.message).toContain("bun scripts/version.ts set 0.1.0");
  });

  test("set writes the version everywhere, only touches the potion-gpui lock entry, and then everything matches", () => {
    const root = repo();
    setVersion(root, "0.2.0");
    expect(readVersion(root)).toBe("0.2.0");
    expect(checkVersionSync("0.2.0", reader(root))).toEqual([]);
    expect(reader(root)("gpui/Cargo.lock")).toContain('name = "other"\nversion = "9.9.9"');
    expect(reader(root)("app/androidApp/build.gradle.kts")).toContain("versionCode = 200");
  });

  test("a CRLF checkout (Windows, core.autocrlf) matches too, and set keeps its line endings", () => {
    const root = repo();
    for (const path of Object.keys(FILES)) writeFileSync(join(root, path), FILES[path]!.replace(/\n/g, "\r\n"));
    setVersion(root, "0.2.0");
    expect(checkVersionSync("0.2.0", reader(root))).toEqual([]);
    expect(reader(root)("gpui/Cargo.lock")).toContain('name = "potion-gpui"\r\nversion = "0.2.0"\r\n');
  });

  test("VERSION must be semver", () => {
    expect(checkVersionSync("v1", reader(repo()))[0]!.message).toContain("not semver");
  });
});

describe("changelog", () => {
  const LOG = "# Changelog\n\n## [Unreleased]\n\n### Fixed\n- Algo.\n\n## [0.1.0] - 2026-11-28\n- Viejo.\n";

  test("reads only the Unreleased entries", () => {
    expect(unreleasedEntries(LOG)).toEqual(["- Algo."]);
  });

  test("code changes without touching the changelog fail; with it, or without code, pass", () => {
    expect(checkChangelog(["hub/src/a.ts"], false, LOG)[0]!.message).toContain('"## [Unreleased]"');
    expect(checkChangelog(["hub/src/a.ts"], true, LOG)).toEqual([]);
    expect(checkChangelog([], false, LOG)).toEqual([]);
  });

  test("a missing changelog or Unreleased section fails", () => {
    expect(checkChangelog([], false, null)[0]!.message).toContain("missing");
    expect(checkChangelog([], false, "# Changelog\n")[0]!.message).toContain("Unreleased");
  });
});

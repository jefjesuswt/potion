import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { repoHealth } from "../src/workspace/repo-health.ts";

const ok = (dir: string) => Object.fromEntries(repoHealth(dir).checks.map((c) => [c.id, c.ok]));

describe("fs.health", () => {
  test("un repo vacío no tiene nada y dice qué falta", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-health-"));
    const h = repoHealth(dir);
    expect(h.stack).toEqual([]);
    expect(h.checks.every((c) => !c.ok && c.detail.length > 0)).toBe(true);
  });

  test("ve harness, linter, tests, feature maps y CI, también en un subproyecto (monorepo)", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-health-"));
    const at = (p: string, text = "") => (mkdirSync(join(dir, p, ".."), { recursive: true }), writeFileSync(join(dir, p), text));
    at(".potion/harness.json", "{}");
    at("web/package.json", JSON.stringify({ scripts: { test: "bun test" } }));
    at("web/biome.json", "{}");
    at("app/build.gradle.kts", 'plugins { id("io.gitlab.arturbosch.detekt") }');
    mkdirSync(join(dir, "docs", "features"), { recursive: true });
    at(".github/workflows/ci.yml", "on: push");
    const h = repoHealth(dir);
    expect(h.stack.sort()).toEqual(["gradle", "node"]);
    expect(ok(dir)).toEqual({ harness: true, lint: true, tests: true, featureMap: true, ci: true });
    expect(h.checks.find((c) => c.id === "lint")!.detail).toContain("web/biome.json");
  });

  test("un harness en un subproyecto no cuenta para la raíz; una carpeta que no existe es un error", () => {
    const dir = mkdtempSync(join(tmpdir(), "potion-health-"));
    mkdirSync(join(dir, "sub", ".potion"), { recursive: true });
    writeFileSync(join(dir, "sub", ".potion", "harness.json"), "{}");
    expect(ok(dir).harness).toBe(false);
    expect(() => repoHealth(join(dir, "nope"))).toThrow(/Not a folder/);
  });
});

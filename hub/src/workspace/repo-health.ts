import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { HealthCheck, RepoHealth } from "../protocol/index.ts";
import { DomainError } from "../shared/domain-error.ts";

/** Marcadores de stack: archivo → nombre. Se buscan en la raíz y un nivel por debajo (monorepos como Potion). */
const STACKS: [string, string][] = [
  ["package.json", "node"],
  ["build.gradle.kts", "gradle"],
  ["build.gradle", "gradle"],
  ["settings.gradle.kts", "gradle"],
  ["go.mod", "go"],
  ["pyproject.toml", "python"],
  ["requirements.txt", "python"],
  ["Cargo.toml", "rust"],
];

/** Configs de linter o formatter conocidas. */
const LINTERS = [
  "biome.json", "biome.jsonc", "eslint.config.js", "eslint.config.mjs", "eslint.config.ts", ".eslintrc", ".eslintrc.json", ".eslintrc.js",
  ".golangci.yml", ".golangci.yaml", "ruff.toml", ".ruff.toml", "detekt.yml", "config/detekt/detekt.yml", ".editorconfig", "rustfmt.toml", ".prettierrc",
];

const TEST_DIRS = ["test", "tests", "__tests__", "spec", join("src", "test")];

const SKIP = new Set(["node_modules", ".git", "build", "dist", ".gradle", ".idea", "target", "vendor", ".venv"]);

/**
 * Lo que un repo tiene para que los agentes no puedan dar por bueno algo roto: harness de gates, linter,
 * tests, feature maps y CI. Solo mira archivos (rápido, sin ejecutar nada): es un checklist, no una garantía.
 */
// ponytail: heurística por nombres de archivo; un linter configurado solo dentro de package.json no se ve.
export function repoHealth(dir: string): RepoHealth {
  const root = resolve(dir);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new DomainError("invalid_path", `Not a folder: ${root}`);
  const roots = [root, ...subdirs(root)];
  const find = (names: string[]) => roots.flatMap((r) => names.map((n) => join(r, n))).filter((p) => existsSync(p));
  const rel = (p: string) => p.slice(root.length + 1).replaceAll("\\", "/") || ".";
  const stack = [...new Set(roots.flatMap((r) => STACKS.filter(([f]) => existsSync(join(r, f))).map(([, s]) => s)))];

  const lint = find(LINTERS).concat(roots.filter((r) => gradleHas(r, /ktlint|detekt|spotless/)).map((r) => join(r, "build.gradle.kts")));
  const tests = find(TEST_DIRS).concat(roots.filter((r) => hasTestScript(r)).map((r) => join(r, "package.json")));
  const workflows = join(root, ".github", "workflows");
  const ci = existsSync(workflows) ? readdirSync(workflows).filter((f) => /\.ya?ml$/.test(f)) : [];

  const check = (id: HealthCheck["id"], label: string, found: string[], missing: string): HealthCheck =>
    ({ id, label, ok: found.length > 0, detail: found.length ? [...new Set(found.map(rel))].slice(0, 3).join(", ") : missing });
  return {
    dir: root,
    stack,
    checks: [
      check("harness", "Gates harness", atRoot(root, ".potion", "harness.json"), "No .potion/harness.json: nothing blocks review on a red build."),
      check("lint", "Linter or formatter", lint, "No linter config found."),
      check("tests", "Tests", tests, "No test folder or test script found."),
      check("featureMap", "Feature maps", atRoot(root, "docs", "features"), "No docs/features/: agents explore the UI blind."),
      check("ci", "CI", ci.map((f) => join(workflows, f)), "No .github/workflows: nothing runs on push."),
    ],
  };
}

/** El archivo o carpeta en la raíz del repo, si existe (el harness y los feature maps no valen en un subproyecto). */
function atRoot(root: string, ...parts: string[]): string[] {
  const p = join(root, ...parts);
  return existsSync(p) ? [p] : [];
}

function subdirs(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !SKIP.has(e.name))
      .map((e) => join(root, e.name));
  } catch {
    return [];
  }
}

function gradleHas(dir: string, re: RegExp): boolean {
  return ["build.gradle.kts", "build.gradle"].some((f) => existsSync(join(dir, f)) && re.test(readFileSync(join(dir, f), "utf8")));
}

function hasTestScript(dir: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { scripts?: Record<string, string> };
    return Boolean(pkg.scripts?.test);
  } catch {
    return false;
  }
}

// Tarjetas que pide la salud del repo (HarnessCards.kt, salud-del-repo.md).

export interface HealthCheck {
  id: "harness" | "lint" | "tests" | "featureMap" | "ci";
  label: string;
  ok: boolean;
  detail: string;
}

/** Respuesta de `fs.health` (hub/src/protocol/harness.ts). */
export interface RepoHealth {
  dir: string;
  stack: string[];
  checks: HealthCheck[];
}

/** Lo que pide `card.create`. */
export interface NewCard {
  projectDir: string;
  title: string;
  body: string;
}

const HOW: Record<HealthCheck["id"], string> = {
  harness: "Write `.potion/harness.json` with a gate per check below (build/typecheck, lint, tests).",
  lint: "Set up the standard linter/formatter for the stack (e.g. Biome, ESLint, ktlint/detekt, ruff, golangci-lint) and a command that fails on errors.",
  tests: "Set up the test runner with one real test that exercises existing code.",
  featureMap: "Create `docs/features/` with a `_template.md` (purpose, files, test data, expected states) and one map for the main screen or flow.",
  ci: "Add `.github/workflows/ci.yml` running the same commands as the harness on push and pull request.",
};

/**
 * «Harden repo»: encarga montar lo que le falta al repo para verificarse solo
 * (mismo texto que `hardenRepoCard` de Compose). null si no falta nada.
 */
export function hardenRepoCard(h: RepoHealth): NewCard | null {
  const missing = h.checks.filter((c) => !c.ok);
  if (missing.length === 0) return null;
  const body = [
    "Make this repo able to catch broken work by itself, so agents can't hand in something that doesn't build or pass.",
    "",
    `Stack: ${h.stack.join(", ") || "unknown: look at the files first"}`,
    "",
    "Missing:",
    ...missing.map((c) => `- ${c.label}: ${c.detail} ${HOW[c.id]}`),
    "",
    "Rules:",
    "- Use the usual tools for this stack; don't add a dependency where a config file is enough.",
    "- Don't change production logic. If a new check fails on existing code, note it in a comment instead of rewriting the code.",
    '- Prove each command works with `harness_run` before saving the harness with `harness_save`. Mark the fast gates (typecheck, lint, unit) `"on": ["turn", "review"]`.',
  ].join("\n");
  return { projectDir: h.dir, title: `Harden repo: ${missing.map((c) => c.label.toLowerCase()).join(", ")}`, body };
}

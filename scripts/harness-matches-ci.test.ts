import { describe, expect, test } from "bun:test";
import { checkHarnessMatchesCi, checkHarnessMatchesCiFiles, type HarnessConfig, type WorkflowConfig } from "./harness-matches-ci.ts";

const HARNESS: HarnessConfig = {
  gates: [
    { name: "invariants", run: "bun scripts/invariants.ts && bun test scripts" },
    { name: "hub tests", run: "bun test", cwd: "hub" },
    { name: "gpui tests", run: ["cargo", "test"], cwd: "gpui" },
  ],
};

const WORKFLOW: WorkflowConfig = {
  jobs: {
    invariants: {
      name: "invariants",
      steps: [{ run: "bun scripts/invariants.ts && bun test scripts" }],
    },
    "hub-tests": {
      name: "hub tests",
      defaults: { run: { "working-directory": "hub" } },
      steps: [{ run: "bun install --frozen-lockfile" }, { run: "bun test" }],
    },
    "gpui-tests": {
      name: "gpui tests",
      steps: [{ run: "cargo test", "working-directory": "gpui" }],
    },
  },
};

describe("harness-matches-ci", () => {
  test("pasa cuando cada gate tiene un job con su mismo nombre, run y cwd", () => {
    expect(checkHarnessMatchesCi(HARNESS, WORKFLOW)).toEqual([]);
  });

  test("falla si falta un job para un gate", () => {
    const { "hub-tests": _, ...rest } = WORKFLOW.jobs!;
    const problems = checkHarnessMatchesCi(HARNESS, { jobs: rest });
    expect(problems).toHaveLength(1);
    expect(problems[0]!.rule).toBe("ci-sync");
    expect(problems[0]!.message).toContain("hub tests");
  });

  test("falla si el comando run diverge", () => {
    const workflow: WorkflowConfig = {
      jobs: {
        ...WORKFLOW.jobs,
        "hub-tests": {
          name: "hub tests",
          defaults: { run: { "working-directory": "hub" } },
          steps: [{ run: "bun test --bail" }],
        },
      },
    };
    const problems = checkHarnessMatchesCi(HARNESS, workflow);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.message).toContain("bun test");
  });

  test("falla si el working-directory no coincide con cwd", () => {
    const workflow: WorkflowConfig = {
      jobs: {
        ...WORKFLOW.jobs,
        "gpui-tests": {
          name: "gpui tests",
          steps: [{ run: "cargo test" }],
        },
      },
    };
    const problems = checkHarnessMatchesCi(HARNESS, workflow);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.message).toContain("expected gpui");
  });

  test("falla si un gate en la raíz tiene working-directory distinto", () => {
    const workflow: WorkflowConfig = {
      jobs: {
        ...WORKFLOW.jobs,
        invariants: {
          name: "invariants",
          steps: [{ run: "bun scripts/invariants.ts && bun test scripts", "working-directory": "scripts" }],
        },
      },
    };
    const problems = checkHarnessMatchesCi(HARNESS, workflow);
    expect(problems).toHaveLength(1);
    expect(problems[0]!.message).toContain("<repo root>");
  });

  test("falla si faltan archivos de entrada", () => {
    const missing = checkHarnessMatchesCiFiles(".potion/harness.json", ".github/workflows/does-not-exist.yml");
    expect(missing).toHaveLength(1);
    expect(missing[0]!.message).toContain("does-not-exist.yml");
  });

  test("el harness y gates.yml reales del repo coinciden", () => {
    expect(checkHarnessMatchesCiFiles()).toEqual([]);
  });
});

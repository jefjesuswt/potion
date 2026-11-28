#!/usr/bin/env bun
/**
 * Comprueba que cada gate de `.potion/harness.json` tiene su job equivalente (nombre, `run` y `cwd`)
 * en `.github/workflows/gates.yml` para que el harness local y el CI no diverjan.
 */
import { existsSync, readFileSync } from "node:fs";
import type { Problem } from "./invariants.ts";

export type HarnessGate = { name: string; run: string | string[]; cwd?: string };
export type HarnessConfig = { gates: HarnessGate[] };

export type WorkflowStep = { name?: string; run?: string; "working-directory"?: string };
export type WorkflowJob = {
  name?: string;
  defaults?: { run?: { "working-directory"?: string } };
  steps?: WorkflowStep[];
};
export type WorkflowConfig = {
  defaults?: { run?: { "working-directory"?: string } };
  jobs?: Record<string, WorkflowJob>;
};

function normalizeRun(run: string | string[]): string {
  return (Array.isArray(run) ? run.join(" ") : run).trim();
}

function normalizeCwd(cwd?: string): string {
  const cleaned = (cwd ?? "").trim().replace(/^\.\//, "").replace(/\/+$/, "");
  return cleaned === "." ? "" : cleaned;
}

export function checkHarnessMatchesCi(harness: HarnessConfig, workflow: WorkflowConfig): Problem[] {
  const problems: Problem[] = [];
  const jobs = Object.entries(workflow.jobs ?? {});
  const workflowCwd = workflow.defaults?.run?.["working-directory"];

  for (const gate of harness.gates) {
    const matches = jobs.filter(([id, job]) => (job?.name ?? id) === gate.name);
    if (matches.length === 0) {
      problems.push({
        rule: "ci-sync",
        message: `Gate "${gate.name}" in .potion/harness.json has no job named "${gate.name}" in .github/workflows/gates.yml.`,
      });
      continue;
    }
    if (matches.length > 1) {
      problems.push({
        rule: "ci-sync",
        message: `Gate "${gate.name}" matches multiple jobs in .github/workflows/gates.yml (${matches.map(([id]) => id).join(", ")}).`,
      });
      continue;
    }

    const [, job] = matches[0]!;
    const expectedRun = normalizeRun(gate.run);
    const expectedCwd = normalizeCwd(gate.cwd);
    const jobCwd = job.defaults?.run?.["working-directory"] ?? workflowCwd;
    const runSteps = (job.steps ?? []).filter((s) => typeof s.run === "string" && s.run.trim() === expectedRun);

    if (runSteps.length === 0) {
      problems.push({
        rule: "ci-sync",
        message: `Job "${gate.name}" in .github/workflows/gates.yml is missing a step with run: ${expectedRun}.`,
      });
      continue;
    }

    const hasMatchingCwd = runSteps.some((s) => normalizeCwd(s["working-directory"] ?? jobCwd) === expectedCwd);
    if (!hasMatchingCwd) {
      const actual = runSteps.map((s) => normalizeCwd(s["working-directory"] ?? jobCwd) || "<repo root>").join(", ");
      problems.push({
        rule: "ci-sync",
        message: `Job "${gate.name}" runs "${expectedRun}" in ${actual}, expected ${expectedCwd || "<repo root>"}.`,
      });
    }
  }

  return problems;
}

export function checkHarnessMatchesCiFiles(
  harnessPath = ".potion/harness.json",
  workflowPath = ".github/workflows/gates.yml",
): Problem[] {
  if (!existsSync(harnessPath)) {
    return [{ rule: "ci-sync", message: `${harnessPath} is missing.` }];
  }
  if (!existsSync(workflowPath)) {
    return [{ rule: "ci-sync", message: `${workflowPath} is missing. Add a GitHub Actions workflow matching ${harnessPath}.` }];
  }

  let harness: HarnessConfig;
  try {
    const parsed = JSON.parse(readFileSync(harnessPath, "utf8")) as Partial<HarnessConfig>;
    if (!Array.isArray(parsed?.gates)) {
      return [{ rule: "ci-sync", message: `${harnessPath} must have a "gates" array.` }];
    }
    harness = parsed as HarnessConfig;
  } catch (err) {
    return [{ rule: "ci-sync", message: `Failed to parse ${harnessPath}: ${(err as Error).message}` }];
  }

  let workflow: WorkflowConfig;
  try {
    const parsed = Bun.YAML.parse(readFileSync(workflowPath, "utf8")) as WorkflowConfig | null;
    if (!parsed || typeof parsed !== "object") {
      return [{ rule: "ci-sync", message: `${workflowPath} is empty or invalid YAML.` }];
    }
    workflow = parsed;
  } catch (err) {
    return [{ rule: "ci-sync", message: `Failed to parse ${workflowPath}: ${(err as Error).message}` }];
  }

  return checkHarnessMatchesCi(harness, workflow);
}

if (import.meta.main) {
  const problems = checkHarnessMatchesCiFiles();
  for (const p of problems) console.error(`✗ [${p.rule}] ${p.message}`);
  if (!problems.length) {
    console.log("✓ harness-matches-ci: every gate in .potion/harness.json matches .github/workflows/gates.yml");
  }
  process.exit(problems.length ? 1 : 0);
}

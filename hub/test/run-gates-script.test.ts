import { describe, expect, test } from "bun:test";
import { parseArgs, selectGates } from "../scripts/run-gates.ts";
import type { Harness } from "../src/gates/harness.ts";

const harness = {
  gates: [
    { name: "invariants", run: "a", timeoutSec: 1, on: ["turn", "review"] },
    { name: "hub tests", run: "b", timeoutSec: 1, on: ["review"] },
    { name: "e2e board", run: "c", timeoutSec: 1, on: ["review"] },
  ],
} as Harness;

describe("run-gates script", () => {
  test("parses --on, repeated --gate and --project", () => {
    expect(parseArgs(["--on", "turn", "--gate", "hub tests", "--project", "/x"])).toEqual({ on: ["turn"], names: ["hub tests"], project: "/x" });
    expect(() => parseArgs(["--bogus"])).toThrow("Unknown argument");
  });

  test("without filters it runs every gate", () => {
    expect(selectGates(harness, { on: [], names: [] }).gates.map((g) => g.name)).toEqual(["invariants", "hub tests", "e2e board"]);
  });

  test("--on and --gate select the union, in harness order", () => {
    expect(selectGates(harness, { on: ["turn"], names: ["hub tests"] }).gates.map((g) => g.name)).toEqual(["invariants", "hub tests"]);
  });

  test("an unknown gate name fails instead of passing silently", () => {
    expect(() => selectGates(harness, { on: [], names: ["hub test"] })).toThrow('No gate named "hub test"');
  });
});

// Tests de la lógica pura del tablero (pipeline.ts). Corren con `bun test`
// (gate `web tests`): fallan antes del cambio y pasan después.
import { describe, expect, test } from "bun:test";
import {
  archiveDoneCount,
  assignable,
  canDirectDone,
  canMarkDone,
  gateSummary,
  needsYou,
  pipelineSteps,
  retries,
  retryLevel,
  reviewers,
  steerTarget,
  stepTip,
  tabOf,
} from "./pipeline.ts";
import type { Card, PersonaSummary, SessionSummary } from "./types.ts";

function card(over: Partial<Card> = {}): Card {
  return {
    id: "c1",
    projectDir: "/p",
    title: "T",
    body: "",
    status: "in_progress",
    assignees: [],
    evidence: [],
    verdicts: [],
    comments: [],
    createdAt: 1,
    updatedAt: 2,
    ...over,
  };
}

function session(over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id: "s1",
    personaId: "p1",
    projectDir: "/p",
    title: "S",
    state: "running",
    createdAt: 1,
    updatedAt: 2,
    ...over,
  };
}

describe("pipelineSteps", () => {
  test("backlog without failures: no strip (all Build)", () => {
    const steps = pipelineSteps(card({ status: "backlog" }));
    expect(steps.map((s) => s.state)).toEqual(["todo", "todo", "todo", "todo"]);
  });
  test("ready: Build at Ready (todo, the next one)", () => {
    const steps = pipelineSteps(card({ status: "ready" }));
    expect(steps[0]).toEqual({ node: "Build", state: "todo" });
  });
  test("in progress with red gates: blue Build, red Gates", () => {
    const c = card({
      gateRun: {
        status: "failed",
        steps: [{ name: "unit tests", status: "failed", output: "boom" }],
        startedAt: 1,
      },
      gateFailures: 3,
    });
    const steps = pipelineSteps(c);
    expect(steps[0]).toEqual({ node: "Build", state: "current" });
    expect(steps[1]).toEqual({ node: "Gates", state: "failed" });
  });
  test("gates verdes en review: Build y Gates done", () => {
    const c = card({
      status: "review",
      gateRun: { status: "passed", steps: [{ name: "unit", status: "passed" }], startedAt: 1 },
    });
    const steps = pipelineSteps(c);
    expect(steps[0]!.state).toBe("done");
    expect(steps[1]!.state).toBe("done");
    expect(steps[2]).toEqual({ node: "Review", state: "current" });
  });
});

describe("retries", () => {
  test("gateFailures plus FAILs since the last PASS", () => {
    const c = card({
      gateFailures: 3,
      verdicts: [
        { id: "v1", verdict: "FAIL", reason: "", evidenceIds: [], by: { kind: "human" }, createdAt: 1 },
        { id: "v2", verdict: "PASS", reason: "", evidenceIds: [], by: { kind: "human" }, createdAt: 2 },
        { id: "v3", verdict: "FAIL", reason: "", evidenceIds: [], by: { kind: "human" }, createdAt: 3 },
      ],
    });
    expect(retries(c)).toBe(4);
  });
  test("level: amber 1-2, red from 3", () => {
    expect(retryLevel(0)).toBe("none");
    expect(retryLevel(1)).toBe("warn");
    expect(retryLevel(2)).toBe("warn");
    expect(retryLevel(3)).toBe("alert");
  });
});

describe("canMarkDone / canDirectDone", () => {
  test("verified always", () => {
    expect(canMarkDone(card({ status: "verified" }))).toBe(true);
  });
  test("review with outside PASS with evidence", () => {
    const c = card({
      status: "review",
      ownerSessionId: "s1",
      verdicts: [
        {
          id: "v",
          verdict: "PASS",
          reason: "",
          evidenceIds: ["e1"],
          by: { kind: "session", sessionId: "s2", personaId: "p" },
          createdAt: 1,
        },
      ],
    });
    expect(canDirectDone(c)).toBe(true);
    expect(canMarkDone(c)).toBe(true);
  });
  test("review with owner PASS: no direct done", () => {
    const c = card({
      status: "review",
      ownerSessionId: "s1",
      verdicts: [
        {
          id: "v",
          verdict: "PASS",
          reason: "",
          evidenceIds: ["e1"],
          by: { kind: "session", sessionId: "s1", personaId: "p" },
          createdAt: 1,
        },
      ],
    });
    expect(canDirectDone(c)).toBe(false);
    expect(canMarkDone(c)).toBe(false);
  });
});

describe("steerTarget", () => {
  test("visible in progress with live owner", () => {
    const c = card({ status: "in_progress", ownerSessionId: "s1" });
    expect(steerTarget(c, [session()])?.id).toBe("s1");
  });
  test("hidden without owner, with stopped session or off course", () => {
    expect(steerTarget(card({ status: "in_progress" }), [session()])).toBeNull();
    expect(
      steerTarget(card({ status: "in_progress", ownerSessionId: "s1" }), [
        session({ state: "stopped" }),
      ]),
    ).toBeNull();
    expect(steerTarget(card({ status: "done", ownerSessionId: "s1" }), [session()])).toBeNull();
  });
});

describe("tabs", () => {
  test("live view: in_progress and review; verified with confirm goes to closed (+live in the Board)", () => {
    expect(tabOf(card({ status: "in_progress" }), null)).toBe("live");
    expect(tabOf(card({ status: "review" }), null)).toBe("live");
    expect(tabOf(card({ status: "verified" }), null)).toBe("closed");
    expect(tabOf(card({ status: "backlog" }), null)).toBe("backlog");
    expect(tabOf(card({ status: "ready" }), null)).toBe("backlog");
    expect(tabOf(card({ status: "done" }), null)).toBe("closed");
    expect(tabOf(card({ status: "blocked" }), null)).toBe("closed");
  });
  test("needsYou: verified asks for confirm", () => {
    expect(needsYou(card({ status: "verified" }), [])).toBe("confirm");
    expect(needsYou(card({ status: "backlog" }), [])).toBeNull();
  });
});

describe("archiveDoneCount", () => {
  test("done enters; verified with outside PASS enters; verified without PASS lands in skipped", () => {
    const done = card({ id: "d", status: "done" });
    const vok = card({
      id: "v",
      status: "verified",
      ownerSessionId: "s1",
      verdicts: [
        {
          id: "x",
          verdict: "PASS",
          reason: "",
          evidenceIds: [],
          by: { kind: "session", sessionId: "s9", personaId: "p" },
          createdAt: 1,
        },
      ],
    });
    const vno = card({ id: "w", status: "verified" });
    const r = archiveDoneCount([done, vok, vno, card({ id: "i", status: "in_progress" })]);
    expect(r.archivable.map((c) => c.id)).toEqual(["d", "v"]);
    expect(r.skipped.map((s) => s.card.id)).toEqual(["w"]);
  });
});

describe("gateSummary / stepTip", () => {  test("without gateRun there is no summary", () => {
    expect(gateSummary(card())).toBeNull();
  });
  test("failure with streak: ✕ gate · n× in a row", () => {
    const c = card({
      gateRun: { status: "failed", steps: [{ name: "unit tests", status: "failed" }], startedAt: 1 },
      gateFailures: 3,
    });
    expect(gateSummary(c)).toBe("✕ unit tests · 3× in a row");
    expect(stepTip("Gates", c)).toContain("✕ unit tests");
  });
  test("running: Gates n/total…", () => {
    const c = card({
      gateRun: {
        status: "running",
        steps: [
          { name: "a", status: "passed" },
          { name: "b", status: "running" },
        ],
        startedAt: 1,
      },
    });
    expect(gateSummary(c)).toBe("Gates 1/2…");
  });
  test("turn gates say so first, like Compose (pipeline.md 2)", () => {
    const steps = [{ name: "lint", status: "passed" as const }, { name: "unit tests", status: "failed" as const }];
    const turn = card({ gateRun: { status: "failed", stage: "turn", steps, startedAt: 1 }, gateFailures: 3 });
    expect(gateSummary(turn)).toBe("Turn · ✕ unit tests · 3× in a row");
    const passed = card({ gateRun: { status: "passed", stage: "turn", steps: [{ name: "lint", status: "passed" }], startedAt: 1 } });
    expect(gateSummary(passed)).toBe("Turn · Gates 1/1 ✓");
    const review = card({ gateRun: { status: "failed", stage: "review", steps, startedAt: 1 } });
    expect(gateSummary(review)).toBe("✕ unit tests");
  });
});

describe("reviewers / assignable", () => {
  const personas: PersonaSummary[] = [
    { id: "c", name: "Coord", role: "coordinador", model: "m", runtime: "claude" },
    { id: "r", name: "Rex", role: "revisor", model: "m", runtime: "claude" },
    { id: "w", name: "Worker", role: "worker", model: "m", runtime: "claude" },
  ];
  test("prefers revisor/verificador; otherwise anyone but coordinador", () => {
    expect(reviewers(personas).map((p) => p.id)).toEqual(["r"]);
    expect(reviewers(personas.filter((p) => p.id !== "r")).map((p) => p.id)).toEqual(["w"]);
    expect(reviewers([])).toEqual([]);
  });
  test("assignables exclude coordinador", () => {
    expect(assignable(personas).map((p) => p.id)).toEqual(["r", "w"]);
  });
});

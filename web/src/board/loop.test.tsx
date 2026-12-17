// Feedback loop y resúmenes del tile (puerto de FeedbackLoop.kt): los mismos
// casos que la captura Compose de «Drawer de personas» (J2, cc3fc67a).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { attemptHistory, evidenceIcon, evidenceView, loopSteps, loopSummary, statusChips, statusTone } from "./loop.ts";
import type { Card, PersonaSummary } from "./types.ts";
import { CardList } from "./Tiles.tsx";

const personas: PersonaSummary[] = [
  { id: "kai", name: "Kai", role: "worker", model: "haiku", runtime: "claude", color: "teal" },
  { id: "vera", name: "Vera", role: "verificador", model: "haiku", runtime: "claude", color: "amber" },
];
const card = (over: Partial<Card> = {}): Card => ({
  id: "2869e4e8-aaaa", projectDir: "/p/demo-app", title: "Drawer de personas", body: "", status: "in_progress",
  assignees: [], evidence: [], verdicts: [], comments: [], createdAt: 1, updatedAt: 2, ...over,
});
const ev = (id: string, path: string) => ({ id, path, kind: "screenshot" as const, addedBy: { kind: "human" as const }, addedAt: 1 });
const fail = { id: "v1", verdict: "FAIL" as const, reason: "no se distingue", evidenceIds: [], by: { kind: "human" as const }, createdAt: 1 };

describe("loopSteps", () => {
  test("evidence + FAIL: Build ✓, Verify ✓, Review ✕, Done pending (Compose card-detail)", () => {
    const c = card({ evidence: [ev("e1", "a.png")], verdicts: [fail] });
    expect(loopSteps(c).map((s) => s.state)).toEqual(["done", "done", "failed", "todo"]);
  });
  test("fresh in progress: Build current", () => {
    expect(loopSteps(card()).map((s) => s.state)).toEqual(["current", "todo", "todo", "todo"]);
  });
  test("done: all done", () => {
    expect(loopSteps(card({ status: "done" })).every((s) => s.state === "done")).toBe(true);
  });
});

describe("summaries", () => {
  test("loop line like the Compose tile", () => {
    expect(loopSummary(card(), personas)).toBe("no evidence");
    expect(loopSummary(card({ evidence: [ev("e1", "a.png")], status: "review" }), personas)).toBe("1 evidence · waiting review");
    expect(loopSummary(card({ verdicts: [fail] }), personas)).toBe("attempt 2 · 1 FAIL");
    expect(loopSummary(card({ blockedReason: "waiting on API" }), personas)).toBe("waiting on API");
  });
  test("attempt history names the actor", () => {
    expect(attemptHistory(card({ verdicts: [fail] }), personas)).toBe("Attempt 1: FAIL by You");
    expect(attemptHistory(card(), personas)).toBeNull();
  });
  test("status chips: All + statuses with cards, human labels", () => {
    const chips = statusChips([card(), card({ id: "b", status: "ready" }), card({ id: "c" })]);
    expect(chips.map((c) => `${c.label} ${c.count}`)).toEqual(["All 3", "Ready 1", "In progress 2"]);
    expect(statusTone("review")).toBe("info");
    expect(statusTone("blocked")).toBe("warn");
    expect(evidenceIcon("x/login-flow.mp4")).toBe("video");
    expect(evidenceIcon("decisions.tsv")).toBe("file");
  });
});

describe("evidenceView", () => {
  const view = (path: string, kind: "test" | "screenshot" | "log" | "trace" | "other" = "other") => evidenceView({ path, kind });
  test("the extension decides, whatever the kind", () => {
    expect(view("a/login.PNG", "test")).toBe("image");
    expect(view("flow.webm", "screenshot")).toBe("video");
    expect(view("README.md", "screenshot")).toBe("text");
    expect(view("decisions.tsv")).toBe("text");
  });
  test("unknown extension: a log is text, anything else is a download", () => {
    expect(view("server.playwright", "log")).toBe("text");
    expect(view("trace.zip", "trace")).toBe("other");
    expect(view("app.apk")).toBe("other");
  });
});

describe("tile", () => {
  test("Compose tile: human status, feature, strip, mascots and loop line; no native controls", () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <CardList
          cards={[card({ feature: "drawer", assignees: ["kai", "vera"], verdicts: [fail] }), card({ id: "done-1", status: "done" })]}
          sessions={[]}
          personas={personas}
          selected={[]}
          onSelect={() => {}}
          selectable
        />
      </MemoryRouter>,
    );
    expect(html).toContain(">In progress<");
    expect(html).not.toContain("in_progress<");
    expect(html).toContain('data-testid="card_feature"');
    expect(html).toContain('data-testid="pipeline_step_review" data-activity="Idle" data-state="failed"');
    expect(html).toContain(">↻1<");
    expect(html).toContain("attempt 2 · 1 FAIL");
    expect(html).toContain('role="checkbox"');
    expect(html).not.toMatch(/<select|type="checkbox"/);
  });
});

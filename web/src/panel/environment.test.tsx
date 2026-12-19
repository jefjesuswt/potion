// Pestaña Environment (panel-agente.md W14-W16) y salud del repo
// (salud-del-repo.md, estados 1-4 y W3).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { hardenRepoCard, type HealthCheck, type RepoHealth } from "../board/harnessCards.ts";
import { EnvironmentTab, MemorySection, type MemoryNote } from "./EnvironmentTab.tsx";
import { RepoHealthSection } from "./RepoHealthSection.tsx";
import type { HubLoad } from "./useHubLoad.ts";

const check = (id: HealthCheck["id"], label: string, ok: boolean, detail: string): HealthCheck => ({ id, label, ok, detail });
const gaps: RepoHealth = {
  dir: "/home/user/potion",
  stack: ["node", "gradle"],
  checks: [
    check("harness", "Gates harness", true, ".potion/harness.json"),
    check("lint", "Linter or formatter", false, "No linter config found."),
    check("ci", "CI", false, "No .github/workflows: nothing runs on push."),
  ],
};
const full: RepoHealth = { ...gaps, checks: gaps.checks.map((c) => ({ ...c, ok: true })) };
const load = <T,>(value: T | null, failed = false): HubLoad<T> => ({ value, failed, reload: () => {} });

describe("Repo health", () => {
  const html = (h: HubLoad<RepoHealth>) => renderToStaticMarkup(<RepoHealthSection health={h} />);

  test("checking, gaps, complete and error", () => {
    expect(html(load<RepoHealth>(null))).toContain("Checking…");
    const some = html(load(gaps));
    for (const t of ["1/3", "No linter config found.", "Harden repo", 'aria-label="Missing"', 'aria-label="Present"']) expect(some).toContain(t);
    expect(html(load(full))).toContain("3/3");
    expect(html(load(full))).not.toContain("harden_repo");
    expect(html(load<RepoHealth>(null, true))).toContain("health_retry");
  });

  test("the card asks only for what is missing", () => {
    const card = hardenRepoCard(gaps)!;
    expect(card.title).toBe("Harden repo: linter or formatter, ci");
    expect(card.projectDir).toBe("/home/user/potion");
    expect(card.body).toContain("Stack: node, gradle");
    expect(card.body).toContain("- CI: No .github/workflows: nothing runs on push. Add `.github/workflows/ci.yml`");
    expect(card.body).not.toContain("- Gates harness");
    expect(hardenRepoCard(full)).toBeNull();
    expect(hardenRepoCard({ ...gaps, stack: [] })!.body).toContain("Stack: unknown: look at the files first");
  });
});

test("memory: loading, empty, notes and error", () => {
  const html = (m: HubLoad<MemoryNote[]>) => renderToStaticMarkup(<MemorySection name="Kai" memory={m} />);
  const note = { title: "Bun first", file: "bun.md", hook: "Use bun, not npm" };
  expect(html(load<MemoryNote[]>(null))).toContain("Loading…");
  expect(html(load<MemoryNote[]>([]))).toContain("No notes yet. Kai saves");
  expect(html(load([note]))).toContain("1 note<");
  expect(html(load([note, note]))).toContain("2 notes");
  expect(html(load([note]))).toContain("Use bun, not npm");
  expect(html(load<MemoryNote[]>(null, true))).toContain("memory_retry");
});

describe("Environment tab", () => {
  const html = (projectDir: string, isGit: boolean) =>
    renderToStaticMarkup(
      <EnvironmentTab
        session={{ id: "s", title: "x", state: "idle", projectDir, model: "haiku", effort: "medium", permissionMode: "default" }}
        persona={{ id: "kai", name: "Kai" }}
        personas={[{ id: "rex", name: "Rex" }]}
        contextTokens={52_000}
        models={[]}
        changes={{ projectDir, isGit, branch: "feat/readme", files: [] }}
        changesFailed={false}
        threads={[1, 2].map((n) => ({ id: `t${n}`, personaId: "rex", title: `Task ${n}`, state: "idle" as const, updatedAt: n }))}
        onNavigate={() => {}}
      />,
    );

  test("facts, context and every background session, newest first", () => {
    const out = html("/home/user/potion", true);
    for (const t of ["/home/user/potion", "feat/readme", "Haiku 5.5 · Medium · Manual", "26 %", "Checking…"]) expect(out).toContain(t);
    expect(out.indexOf("env_session_t2")).toBeLessThan(out.indexOf("env_session_t1"));
    expect(out).toContain("env_session_t1");
  });

  test("no git and no environment", () => {
    expect(html("/home/user/notes", false)).toContain("Not a git repository");
    const none = html("/home/user/.potion/chats", false);
    expect(none).toContain("No environment");
    expect(none).not.toContain("Branch");
    expect(none).not.toContain("Repo health");
  });
});

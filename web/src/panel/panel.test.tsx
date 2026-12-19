// Panel del agente (panel-agente.md, estados W1-W12): secciones, hilos y diff.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { eventsToItems } from "../chat/transcript.ts";
import type { SessionEventPayload, WorkspaceChanges } from "../chat/chatTypes.ts";
import { pendingPlan } from "../requests/fixtures.ts";
import { planMeta } from "../requests/PlanCard.tsx";
import { useSessions } from "../sessions/store.ts";
import type { SessionSummary } from "../sessions/types.ts";
import { setHubRequest } from "../client/hub-request.ts";
import { AgentTab, connectorLabel, connectorStatus, type AgentTabProps } from "./AgentTab.tsx";
import { ChangesTab } from "./ChangesTab.tsx";
import { diffBody } from "./diff.ts";
import { latestPlan, outputsOf } from "./usePanelData.ts";

const changes: WorkspaceChanges = {
  projectDir: "/home/user/potion",
  isGit: true,
  branch: "feat/readme",
  files: [
    { path: "docs/README.md", status: "M", added: 40, removed: 3 },
    { path: "new.ts", status: "??", added: 1, removed: 0 },
  ],
};
const ev = (seq: number, event: SessionEventPayload["event"]): SessionEventPayload => ({ seq, sessionId: "s-1", ts: seq, event });

function render(props: Partial<AgentTabProps> = {}): string {
  const base: AgentTabProps = {
    session: { id: "s-1", title: "Readme", state: "idle", projectDir: "/home/user/potion", model: "haiku", permissionMode: "default" },
    persona: { id: "kai", name: "Kai" },
    personas: [{ id: "rex", name: "Rex" }],
    items: [],
    contextTokens: 52_000,
    models: [],
    changes,
    threads: [],
    data: { plan: null, commands: [], outputs: [], connectors: [] },
    onChanges: () => {},
    onCommands: () => {},
    onEnvironment: () => {},
    onNavigate: () => {},
  };
  return renderToStaticMarkup(<AgentTab {...base} {...props} />);
}

describe("Agent tab", () => {
  test("summary: state, environment, context and changes", () => {
    const html = render();
    for (const t of ["Kai · Ready", "feat/readme", "26 %", "52k / 200k tokens", "2 files", "+41", "−3", "No plan yet", "None running", "No outputs yet", "Listed when the session starts"]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain("Agent threads");
  });

  test("working: the tool in flight and the last message, not an agent notice", () => {
    const items = eventsToItems([
      ev(1, { kind: "text", messageId: "m", text: "Voy con **ello**" }),
      ev(2, { kind: "user_message", text: "[potion] child done", from: { kind: "potion" } }),
      ev(3, { kind: "tool_use", toolUseId: "t", name: "Bash", summary: "Bash · bun test" }),
    ]);
    const session = { id: "s-1", title: "x", state: "running", projectDir: "/home/user/potion" };
    const html = render({ items, session });
    expect(html).toContain("Bash · bun test");
    expect(html).toContain("Voy con ello");
    expect(html).not.toContain("child done");
    expect(render({ items, session: { ...session, state: "queued" } })).toContain("Starts when a slot frees up");
  });

  test("threads, commands, plan, outputs, connectors and unmeasured context", () => {
    const html = render({
      contextTokens: 0,
      threads: [
        { id: "a", personaId: "rex", title: "Review the diff", state: "running", updatedAt: 2 },
        { id: "b", personaId: "rex", title: "Old one", state: "idle", updatedAt: 1 },
      ],
      data: {
        plan: pendingPlan,
        commands: [{ sessionId: "s-1", commandId: "t", description: "bun dev", status: "running", startedAt: 1, endedAt: null }],
        outputs: [{ projectDir: "/p", name: "demo", title: "Demo page", entry: "index.html", latest: 2, versions: [] }],
        connectors: [{ name: "plugin:slack:slack", status: "needs-auth" }],
      },
    });
    for (const t of ["Review the diff", "Rex · Working", "1 more", "1 running", "Add a README", "v2 · 2 comments", "Demo page", "Needs sign-in", "Measured when the first turn ends"]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain("Old one");
  });

  test("connector names and states", () => {
    expect(connectorLabel("plugin:slack:slack")).toBe("slack");
    expect(connectorLabel("potion")).toBe("potion");
    expect(connectorStatus("failed")).toEqual({ text: "Failed", tone: "err" });
    expect(connectorStatus("weird")).toEqual({ text: "weird", tone: "neutral" });
  });

  test("latest plan, outputs of the session and singular comment", () => {
    const old = { ...pendingPlan, id: "old", updatedAt: 1 };
    expect(latestPlan([old, pendingPlan])?.id).toBe("plan-1");
    expect(latestPlan([])).toBeNull();
    const art = (name: string, sessionId: string | null) => ({ projectDir: "/p", name, title: name, entry: "i", latest: 1, versions: [{ version: 1, createdAt: 1, sessionId }] });
    expect(outputsOf([art("a", "s-1"), art("b", null), art("c", "s-2")], "s-1").map((a) => a.name)).toEqual(["a"]);
    expect(planMeta({ ...pendingPlan, comments: pendingPlan.comments.slice(0, 1) })).toBe("v2 · 1 comment");
  });
});

describe("Changes tab", () => {
  const html = (c: WorkspaceChanges | null, failed = false) =>
    renderToStaticMarkup(<ChangesTab sessionId="s-1" state={{ changes: c, failed, reload: () => Promise.resolve() }} />);
  test("files, empty, no repo, loading and error", () => {
    expect(html(changes)).toContain("Branch · feat/readme");
    expect(html(changes)).toContain(">new<");
    expect(html({ ...changes, files: [] })).toContain("No uncommitted changes.");
    expect(html({ ...changes, isGit: false, files: [] })).toContain("a git repository");
    expect(html(null)).toContain("Loading changes…");
    expect(html(null, true)).toContain("changes_retry");
  });

  test("diff body: no git header, and content that looks like one is kept", () => {
    const lines = diffBody("diff --git a/x b/x\nindex 1..2\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n same\n--- old comment\n+new\n");
    expect(lines.map((l) => l.kind)).toEqual(["hunk", "context", "removed", "added"]);
    expect(diffBody("Binary files a/x and b/x differ\n")).toEqual([]);
  });
});

test("session.status updates the list; an unknown session asks for it again", async () => {
  const s = { id: "a", personaId: "rex", projectDir: "", title: "A", state: "idle", createdAt: 0, updatedAt: 0 } as SessionSummary;
  const asked: string[] = [];
  setHubRequest(((type: string) => {
    asked.push(type);
    return Promise.resolve([s, { ...s, id: "b" }]);
  }) as never);
  try {
    useSessions.setState({ sessions: [s] });
    useSessions.getState().status({ sessionId: "a", state: "running" }, 7);
    expect(useSessions.getState().sessions[0]).toMatchObject({ state: "running", title: "A", updatedAt: 7 });
    expect(asked).toEqual([]);
    useSessions.getState().status({ sessionId: "b", state: "running" });
    await Promise.resolve();
    await Promise.resolve();
    expect(asked).toEqual(["sessions.list"]);
    expect(useSessions.getState().sessions).toHaveLength(2);
  } finally {
    setHubRequest(null);
    useSessions.setState({ sessions: [] });
  }
});

// J4 (tarjeta 4fa2b48c): Sessions, Agent sessions, nueva suelta e hilo como
// Compose — textos, test tags y sin controles nativos (pasan sin hub).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { ago, folderLabel, isNoEnvironment, stateTitle } from "./types.ts";

const wrap = (el: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{el}</MemoryRouter>);

describe("J4 helpers", () => {
  test("ago like BoardModel.kt: now, min, h, d", () => {
    const now = 10 * 86_400_000;
    expect(ago(now - 20_000, now)).toBe("now");
    expect(ago(now - 3 * 60_000, now)).toBe("3 min ago");
    expect(ago(now - 125 * 60_000, now)).toBe("2 h ago");
    expect(ago(now - 9 * 86_400_000, now)).toBe("9 d ago");
  });
  test("folder: the hub chats dir or empty is No environment", () => {
    expect(isNoEnvironment("/home/u/.potion/chats/c1")).toBe(true);
    expect(isNoEnvironment("")).toBe(true);
    expect(folderLabel("/home/u/.potion/chats")).toBe("No environment");
    expect(folderLabel("/home/u/coding/demo-app/")).toBe("demo-app");
  });
  test("state with the Compose label", () => {
    expect(stateTitle("stopped")).toBe("Stopped");
    expect(stateTitle("idle")).toBe("Ready");
    expect(stateTitle("running")).toBe("Working");
  });
});

describe("J4 screens", () => {
  test("Sessions: header with reload and +, Claude Code chip before opencode, colored badges", async () => {
    const { LooseList } = await import("./LooseSessions.tsx");
    const html = wrap(
      <LooseList
        loose={[
          { runtime: "opencode", id: "o1", title: "RequestCard en web 1.2", projectDir: "/c/potion-388a9efa", updatedAt: Date.now(), canFork: true },
          { runtime: "claude", id: "c1", title: "Review", projectDir: "/h/.potion/chats/x", updatedAt: Date.now() - 60_000, canFork: true },
        ]}
        looseSearched={[]}
        nodes={[]}
        loaded
      />,
    );
    for (const tag of ["loose_reload", "loose_new", "loose_filter_all", "loose_filter_claude", "loose_filter_opencode", "loose_session_row_o1"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    expect(html.indexOf("loose_filter_claude")).toBeLessThan(html.indexOf("loose_filter_opencode"));
    expect(html).toContain('data-tone="ok"');
    expect(html).toContain('data-tone="info"');
    expect(html).toContain("No environment");
    expect(html).toContain(">now<");
    expect(html).not.toContain("New session</a>");
  });

  test("Sessions: loose.list error with Retry", async () => {
    const { LooseList } = await import("./LooseSessions.tsx");
    const html = wrap(<LooseList loose={null} looseSearched={[]} nodes={[]} loaded error="timeout" />);
    expect(html).toContain('data-testid="loose_error"');
    expect(html).toContain("Retry");
  });

  test("Agent sessions: All + personas, mascot and Ada · Stopped · from Kai", async () => {
    const { AgentSessionsList } = await import("./AgentSessions.tsx");
    const names: Record<string, string> = { ada: "Ada", kai: "Kai" };
    const html = wrap(
      <AgentSessionsList
        sessions={[
          { id: "p", personaId: "kai", projectDir: "/p", environment: "/p", title: "Contar", state: "idle", parentSessionId: null, createdAt: 1, updatedAt: 1 },
          { id: "t", personaId: "ada", projectDir: "/p", environment: "/p", title: "Plan: modo oscuro", state: "stopped", parentSessionId: "p", startedBy: "agent", createdAt: 1, updatedAt: Date.now() - 5 * 60_000 },
        ]}
        personaName={(id) => names[id] ?? id}
        personas={[{ id: "ada", name: "Ada", role: "coordinador" }, { id: "kai", name: "Kai" }]}
      />,
    );
    expect(html).toContain('data-testid="agent_sessions_filter_all"');
    expect(html).toContain('data-testid="agent_session_row_t"');
    expect(html).toContain("Ada · Stopped · from Kai");
    expect(html).toContain("5 min ago");
    expect(html).toContain("kit-mascot");
    expect(html.indexOf(">Ada<")).toBeLessThan(html.indexOf(">Kai<"));
  });

  test("Agent sessions empty: header and empty state", async () => {
    const { AgentSessionsList } = await import("./AgentSessions.tsx");
    const html = wrap(<AgentSessionsList sessions={[]} personaName={(id) => id} />);
    expect(html).toContain('data-testid="screen_header"');
    expect(html).toContain('data-testid="agent_sessions_empty"');
  });

  test("New loose session: no native select", async () => {
    const { LooseNew } = await import("./LooseSessions.tsx");
    const html = wrap(<LooseNew nodes={[{ id: "laptop", name: "laptop", online: true }]} loose={[]} />);
    expect(html).toContain('data-testid="loose_new_screen"');
    expect(html).toContain('data-testid="loose_new_text"');
    expect(html).not.toContain("<select");
  });

  test("Thread: composer with Annotate and Send; the launcher signs what it asked", async () => {
    const { ThreadView, toThreadMessages } = await import("./ThreadView.tsx");
    const msgs = toThreadMessages("c", "Ada", [
      { seq: 1, ts: 1, event: { kind: "user_message", text: "haz el plan" } },
      { seq: 2, ts: 2, event: { kind: "text", text: "listo" } },
    ], "Kai");
    expect(msgs.map((m) => m.author)).toEqual(["Kai", "Ada"]);
    const child = {
      id: "c", personaId: "ada", projectDir: "/p", environment: "/p", title: "Plan: modo oscuro",
      state: "stopped" as const, parentSessionId: "p", startedBy: "agent" as const, createdAt: 1, updatedAt: 3,
    };
    const parent = { id: "p", personaId: "kai", projectDir: "/p", environment: "/p", title: "Contar", state: "idle" as const, parentSessionId: null, createdAt: 1, updatedAt: 2 };
    const { HubClient } = await import("../client/hub.ts");
    const { HubContext } = await import("../client/context.tsx");
    const hub = new HubClient({ url: "ws://127.0.0.1:0/ws", token: null });
    const html = wrap(
      <HubContext.Provider value={hub}>
        <ThreadView child={child} parent={parent} cards={[]} nodes={null} personas={[{ id: "ada", name: "Ada" }, { id: "kai", name: "Kai" }]} />
      </HubContext.Provider>,
    );
    expect(html).toContain("Annotate");
    expect(html).toContain("Send");
    expect(html).toContain('placeholder="Write to Ada…"');
    expect(html).toContain("Ada · Stopped · from Kai");
    expect(html).toContain('data-testid="thread_parent"');
    expect(html).not.toContain("board-tile__title");
  });

  test("Thread verdict: keeps the reviewer findings as rich text and adds the verdict card", async () => {
    const { ThreadBody } = await import("./ThreadView.tsx");
    const text = 'Found two issues: the login button has no label.\n\n```json\n{"verdict": "FAIL", "reason": "missing label"}\n```';
    const html = wrap(<ThreadBody text={text} cards={[]} />);
    expect(html).toContain("Found two issues: the login button has no label.");
    expect(html).toContain('data-testid="verdict_card"');
    expect(html).toContain("missing label");
    expect(html.split("Found two issues").length - 1).toBe(1);
  });

  test("Thread without parent (hub review): the brief goes right, signed by its origin", async () => {
    const { toThreadMessages, threadSide } = await import("./ThreadView.tsx");
    const msgs = toThreadMessages("r", "Rex", [
      { seq: 1, ts: 1, event: { kind: "user_message", text: "Review the card." } },
      { seq: 2, ts: 2, event: { kind: "text", text: "Looking." } },
    ], "Review");
    expect(msgs.map((m) => [m.author, threadSide(m, "r")])).toEqual([["Review", "user"], ["Rex", "assistant"]]);
    // Mismo agente a los dos lados (Kai lanza a Kai): el lado no depende del nombre.
    const same = toThreadMessages("c", "Kai", [{ seq: 1, ts: 1, event: { kind: "user_message", text: "go" } }], "Kai");
    expect(threadSide(same[0]!, "c")).toBe("user");
    expect(threadSide({ sessionId: "p", asked: false }, "c")).toBe("user");
  });
});

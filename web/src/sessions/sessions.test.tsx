// Tests 1.3: filtros, tareas, archivadas y test tags (pasan sin hub).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import {
  envOfSession,
  isArchivedSession,
  sortAgentSessions,
  starterOf,
} from "./types.ts";
import { matchesEnv as matchesEnvForTest } from "./environment.ts";
import { pendingDeps as pendingDepsForTest } from "./BlockedBy.tsx";

void isArchivedSession;

describe("sessions helpers", () => {
  test("starter: parent without startedBy is agent; without anything is you", () => {
    expect(starterOf({ parentSessionId: "p" })).toBe("agent");
    expect(starterOf({ parentSessionId: null })).toBe("you");
    expect(starterOf({ startedBy: "review", parentSessionId: null })).toBe("review");
  });

  test("agent sessions: sorts waiting > working > rest", () => {
    const list = sortAgentSessions([
      { state: "idle", updatedAt: 3 },
      { state: "running", updatedAt: 1 },
      { state: "waiting_permission", updatedAt: 2 },
    ]);
    expect(list.map((s) => s.state)).toEqual(["waiting_permission", "running", "idle"]);
  });

  test("archived: stopped 10 days ago yes, yesterday no", () => {
    const now = 1_800_000_000_000;
    expect(isArchivedSession({ state: "stopped", updatedAt: now - 10 * 86_400_000 }, now)).toBe(true);
    expect(isArchivedSession({ state: "stopped", updatedAt: now - 86_400_000 }, now)).toBe(false);
    expect(isArchivedSession({ state: "idle", updatedAt: now - 30 * 86_400_000 }, now)).toBe(false);
  });

  test("env: null means no folder; missing field falls back to projectDir", () => {
    expect(envOfSession({ environment: null, projectDir: "/a" })).toBe(null);
    expect(envOfSession({ projectDir: "/a" })).toBe("/a");
    expect(matchesEnvForTest("/potion", "all")).toBe(true);
    expect(matchesEnvForTest("/potion", "/potion")).toBe(true);
    expect(matchesEnvForTest("/kitto", "/potion")).toBe(false);
    expect(matchesEnvForTest(null, "none")).toBe(true);
  });

  test("deps: done y verified valen; el resto bloquea", () => {
    const byId = new Map([
      ["a", { id: "a", title: "A", status: "done" }],
      ["b", { id: "b", title: "B", status: "verified" }],
      ["c", { id: "c", title: "C", status: "in_progress" }],
    ]);
    expect(pendingDepsForTest({ id: "x", title: "X", status: "ready", after: ["a", "b", "c", "zzz"] }, byId)).toEqual({
      titles: ["C"],
      missing: ["zzz"],
    });
  });
});

describe("sessions store", () => {
  test("reload pide personas con sesiones: sin ventana con id en vez de nombre", async () => {
    const { useSessions } = await import("./store.ts");
    const { setHubRequest } = await import("../client/hub-request.ts");
    let personasRequested = false;
    setHubRequest(((type: string) => {
      if (type === "sessions.list") {
        // Si personas.list aún no se pidió, espera a que se pida (el código
        // viejo la pedía después: esto se quedaría colgado y el test falla).
        if (!personasRequested) {
          return (async () => {
            const deadline = Date.now() + 1000;
            while (!personasRequested && Date.now() < deadline) {
              await new Promise((r) => setTimeout(r, 10));
            }
            if (!personasRequested) throw new Error("personas.list arrived after sessions.list (race from ada)");
            return [];
          })();
        }
        return Promise.resolve([]);
      }
      if (type === "personas.list") {
        personasRequested = true;
        return Promise.resolve([{ id: "ada", name: "Ada" }]);
      }
      return Promise.resolve([]);
    }) as never);
    try {
      useSessions.setState({ sessions: [], personas: [], loaded: false, error: null });
      await useSessions.getState().reload();
      expect(useSessions.getState().personas).toEqual([{ id: "ada", name: "Ada" }]);
    } finally {
      setHubRequest(null);
    }
  });

  test("reload publica nodes al llegar, sin esperar a loose", async () => {
    const { useSessions } = await import("./store.ts");
    const { setHubRequest } = await import("../client/hub-request.ts");
    let resolveLoose!: (v: unknown) => void;
    const laptop = { id: "laptop", name: "laptop", online: false };
    setHubRequest(((type: string) => {
      // loose.list queda colgada a propósito; nodes.list resuelve enseguida.
      // El código viejo publicaba nodes solo cuando resolvía la secundaria
      // más lenta: con loose colgada, nodes seguía vacío (flake
      // loose_pick_machine). El nuevo lo publica al llegar.
      if (type === "loose.list") return new Promise((res) => (resolveLoose = res));
      if (type === "nodes.list") return Promise.resolve([laptop]);
      return Promise.resolve([]);
    }) as never);
    try {
      useSessions.setState({ nodes: null, loose: null, loaded: false, error: null });
      const done = useSessions.getState().reload();
      const deadline = Date.now() + 1000;
      while (useSessions.getState().nodes === null && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 10));
      }
      expect(useSessions.getState().nodes).toEqual([laptop]);
      resolveLoose([]);
      await done;
      expect(useSessions.getState().loose).toEqual([]);
    } finally {
      setHubRequest(null);
    }
  });
});

describe("sessions tags", () => {
  test("list: brings session_list, filters and task row", async () => {
    const { SessionList } = await import("./SessionList.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SessionList
          sessions={[
            { id: "s1", personaId: "ada", projectDir: "/p", environment: "/p", title: "Ada", state: "idle", parentSessionId: null, createdAt: 1, updatedAt: 2 },
            { id: "s2", personaId: "kai", projectDir: "/p", environment: "/p", title: "Kai agent", state: "running", parentSessionId: "s1", createdAt: 1, updatedAt: 3 },
          ]}
          loaded
          error={null}
          personas={[{ id: "ada", name: "Ada" }]}
        />
      </MemoryRouter>,
    );
    // Portada como MobileHome: sin pestañas; las archivadas salen al final solo si hay.
    for (const tag of ["session_list", "env_selector", "agent_sessions", "session_row_s1", "board_fab", "persona_row-0"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
  });

  test("loose: rows with runtime and machine badge", async () => {
    const { LooseList } = await import("./LooseSessions.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LooseList
          loose={[
            { runtime: "claude", id: "abc", title: "Claude chat", projectDir: "/p", updatedAt: 2, canFork: true, nodeId: "laptop" },
            { runtime: "agy", id: "def", title: "Agy chat", projectDir: "/p", updatedAt: 1, canFork: false },
          ]}
          looseSearched={["~/.claude"]}
          nodes={[{ id: "laptop", name: "laptop", online: false }]}
          loaded
        />
      </MemoryRouter>,
    );
    for (const tag of ["loose_session_row_abc", "loose_runtime_badge", "loose_machine", "loose_new", "loose_filter_machine_all", "loose_filter_machine_main", "loose_filter_machine_laptop"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    expect(html).toContain("Claude Code");
    expect(html).toContain("laptop · offline");
  });

  test("offline loose: warning and footer without continue in the detail", async () => {
    const { LooseDetail } = await import("./LooseSessions.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <LooseDetail
          session={{ runtime: "claude", id: "abc", title: "Claude chat", projectDir: "/p", updatedAt: 2, canFork: true, nodeId: "laptop" }}
          nodes={[{ id: "laptop", name: "laptop", online: false }]}
        />
      </MemoryRouter>,
    );
    for (const tag of ["loose_detail", "loose_machine_offline", "loose_offline_note"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    for (const tag of ["loose_continue_fork", "loose_continue_here", "loose_continue_just_read"]) {
      expect(html).not.toContain(`data-testid="${tag}"`);
    }
  });

  test("detalle: paradas, hilos hijos, steer y anotar pendiente", async () => {
    const { SessionDetail } = await import("./SessionDetail.tsx");
    const { HubContext } = await import("../client/context.tsx");
    const { HubClient } = await import("../client/hub.ts");
    const hub = new HubClient({ url: "ws://127.0.0.1:0/ws", token: null });
    const session = {
      id: "s1", personaId: "kai", projectDir: "/p", environment: "/p", title: "Kai",
      state: "stopped" as const, parentSessionId: "p1", createdAt: 1, updatedAt: 2,
    };
    const parent = {
      id: "p1", personaId: "ada", projectDir: "/p", environment: "/p", title: "Ada",
      state: "idle" as const, parentSessionId: null, createdAt: 1, updatedAt: 2,
    };
    const child = {
      id: "c1", personaId: "vera", projectDir: "/p", environment: "/p", title: "Vera",
      state: "running" as const, parentSessionId: "s1", startedBy: "agent" as const, createdAt: 1, updatedAt: 3,
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HubContext.Provider value={hub}>
          <SessionDetail session={session} sessions={[session, parent, child]} cards={[]} nodes={null} personas={[{ id: "kai", name: "Kai" }, { id: "vera", name: "Vera" }]} />
        </HubContext.Provider>
      </MemoryRouter>,
    );
    // Parada: se ve como un chat normal (chat.md 21); escribir la reanuda sin aviso.
    for (const tag of ["session_detail", "chat_header", "open_agent_btn", "composer_text", "composer_send"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    // Los hilos hijos ya no van sobre el compositor: están en el panel (panel-agente.md W5).
    expect(html).not.toContain("thread_strip");
    expect(html).not.toContain("agent_notice_row");
    expect(html).not.toContain("session_stopped_note");
    expect(html).not.toContain("chat_state");
    expect(html).toContain("Message Kai…");
    expect(html).not.toContain("thread_send_hint");
    expect(html).not.toContain("/session/p1");
  });

  test("detalle offline: aviso y compositor apagado con el aviso de nodo", async () => {
    const { SessionDetail } = await import("./SessionDetail.tsx");
    const { HubContext } = await import("../client/context.tsx");
    const { HubClient } = await import("../client/hub.ts");
    const hub = new HubClient({ url: "ws://127.0.0.1:0/ws", token: null });
    const session = {
      id: "s1", personaId: "kai", projectDir: "/p", environment: "/p", title: "Kai",
      state: "running" as const, parentSessionId: null, nodeId: "n1", createdAt: 1, updatedAt: 2,
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HubContext.Provider value={hub}>
          <SessionDetail session={session} sessions={[session]} cards={[]} nodes={[{ id: "n1", name: "laptop", online: false }]} personas={[{ id: "kai", name: "Kai" }]} />
        </HubContext.Provider>
      </MemoryRouter>,
    );
    // El nodo sale marcado y el compositor deja el aviso en vez del campo.
    for (const tag of ["loose_offline_note", "composer_offline_notice"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    expect(html).not.toContain('data-testid="composer_text"');
  });

  test("agent sessions: chip shows own and launched ones", async () => {
    const { AgentSessionsList } = await import("./AgentSessions.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AgentSessionsList
          sessions={[
            { id: "p", personaId: "ada", projectDir: "/p", environment: "/p", title: "Ada", state: "idle", parentSessionId: null, createdAt: 1, updatedAt: 1 },
            { id: "t1", personaId: "kai", projectDir: "/p", environment: "/p", title: "T1", state: "running", parentSessionId: "p", createdAt: 1, updatedAt: 3 },
            { id: "t2", personaId: "vera", projectDir: "/p", environment: "/p", title: "T2", state: "idle", parentSessionId: "p", createdAt: 1, updatedAt: 2 },
          ]}
          personaName={(id) => ({ ada: "Ada", kai: "Kai", vera: "Vera" } as Record<string, string>)[id] ?? id}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-testid="agent_sessions_persona"');
    expect(html).toContain(">Ada<");
    expect(html).toContain(">Kai<");
    expect(html).toContain("from Ada");
  });

  test("thread: merges parent+child by date and the notice opens the thread", async () => {
    const { mergeHistories, toThreadMessages, ThreadView } = await import("./ThreadView.tsx");
    const { HubContext } = await import("../client/context.tsx");
    const { HubClient } = await import("../client/hub.ts");
    const merged = mergeHistories(
      toThreadMessages("c", "Kai", [{ seq: 2, ts: 20, sessionId: "c", event: { kind: "text", messageId: "m", text: "voy" } }]),
      toThreadMessages("p", "Ada", [{ seq: 1, ts: 10, sessionId: "p", event: { kind: "user_message", text: "mira", mode: "steer" } }]),
    );
    expect(merged.map((m) => m.text)).toEqual(["mira", "voy"]);
    expect(merged[0]?.author).toBe("Ada");
    const child = {
      id: "c", personaId: "kai", projectDir: "/p", environment: "/p", title: "Kai · login",
      state: "waiting_permission" as const, parentSessionId: "p", startedBy: "agent" as const, createdAt: 1, updatedAt: 3,
    };
    const parent = {
      id: "p", personaId: "ada", projectDir: "/p", environment: "/p", title: "Ada",
      state: "idle" as const, parentSessionId: null, createdAt: 1, updatedAt: 2,
    };
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <HubContext.Provider value={new HubClient({ url: "ws://127.0.0.1:0/ws", token: null })}>
          <ThreadView child={child} parent={parent} cards={[]} nodes={null} personas={[{ id: "kai", name: "Kai" }, { id: "ada", name: "Ada" }]} />
        </HubContext.Provider>
      </MemoryRouter>,
    );
    for (const tag of ["thread_view", "thread_send_hint", "thread_send_btn", "thread_note_btn"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    expect(html).toContain("from Ada");
    expect(html).toContain("/session/p");
  });

  test("new loose: hub personaId and recents by machine", async () => {
    const { loosePersonaId, recentFolders } = await import("./LooseSessions.tsx");
    expect(loosePersonaId("claude")).toBe("loose-claude");
    const loose = [
      { runtime: "claude" as const, id: "a", title: "A", projectDir: "/pa", updatedAt: 5, canFork: true },
      { runtime: "claude" as const, id: "b", title: "B", projectDir: "/pb", updatedAt: 9, canFork: true, nodeId: "laptop" },
      { runtime: "agy" as const, id: "c", title: "C", projectDir: "/pa", updatedAt: 7, canFork: false },
    ];
    expect(recentFolders(loose, "main")).toEqual(["/pa"]);
    expect(recentFolders(loose, "laptop")).toEqual(["/pb"]);
  });

  test("empty: environment without sessions warns", async () => {
    const { SessionList } = await import("./SessionList.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SessionList
          sessions={[
            { id: "s1", personaId: "ada", projectDir: "/kitto", environment: "/kitto", title: "K", state: "idle", parentSessionId: null, createdAt: 1, updatedAt: 2 },
          ]}
          loaded
          error={null}
          envChoice="/potion"
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-testid="env_empty"');
  });

  test("blocked: chip with the title it waits for", async () => {
    const { BlockedBy } = await import("./BlockedBy.tsx");
    const html = renderToStaticMarkup(<BlockedBy waitingOn={["Login screen"]} />);
    expect(html).toContain('data-testid="card_blocked_by"');
    expect(html).toContain("Waiting for Login screen");
  });
});

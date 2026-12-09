// Tests 1.3: filtros, tareas, archivadas y test tags (pasan sin hub).
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import {
  envOfSession,
  isArchivedSession,
  sortAgentTasks,
  starterOf,
} from "./types.ts";
import { matchesEnv as matchesEnvForTest } from "./environment.ts";
import { pendingDeps as pendingDepsForTest } from "./SessionDetail.tsx";

void isArchivedSession;

describe("sessions helpers", () => {
  test("starter: parent sin startedBy es agent; sin nada es you", () => {
    expect(starterOf({ parentSessionId: "p" })).toBe("agent");
    expect(starterOf({ parentSessionId: null })).toBe("you");
    expect(starterOf({ startedBy: "review", parentSessionId: null })).toBe("review");
  });

  test("tasks: ordena espera > trabajo > resto", () => {
    const list = sortAgentTasks([
      { state: "idle", updatedAt: 3 },
      { state: "running", updatedAt: 1 },
      { state: "waiting_permission", updatedAt: 2 },
    ]);
    expect(list.map((s) => s.state)).toEqual(["waiting_permission", "running", "idle"]);
  });

  test("archived: stopped de hace 10 días sí, la de ayer no", () => {
    const now = 1_800_000_000_000;
    expect(isArchivedSession({ state: "stopped", updatedAt: now - 10 * 86_400_000 }, now)).toBe(true);
    expect(isArchivedSession({ state: "stopped", updatedAt: now - 86_400_000 }, now)).toBe(false);
    expect(isArchivedSession({ state: "idle", updatedAt: now - 30 * 86_400_000 }, now)).toBe(false);
  });

  test("env: null es sin carpeta; sin campo cae a projectDir", () => {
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

describe("sessions tags", () => {
  test("lista: trae session_list, filtros y fila de tareas", async () => {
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
    for (const tag of ["session_list", "env_selector", "agent_tasks", "session_filter_active", "session_filter_archived", "session_row_s1"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
  });

  test("suelta: filas con insignia de runtime y máquina", async () => {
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

  test("suelta offline: aviso y pie sin continuar en el detalle", async () => {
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
        <SessionDetail session={session} sessions={[session, parent, child]} cards={[]} nodes={null} personas={[{ id: "kai", name: "Kai" }, { id: "vera", name: "Vera" }]} />
      </MemoryRouter>,
    );
    for (const tag of ["session_detail", "session_stopped_note", "agent_notice_row", "thread_send_hint", "thread_send_btn", "thread_note_btn"]) {
      expect(html).toContain(`data-testid="${tag}"`);
    }
    expect(html).toContain("/session/c1");
    expect(html).not.toContain("/session/p1");
  });

  test("tareas: el chip enseña las propias y las lanzadas", async () => {
    const { AgentTasksList } = await import("./AgentTasks.tsx");
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AgentTasksList
          sessions={[
            { id: "p", personaId: "ada", projectDir: "/p", environment: "/p", title: "Ada", state: "idle", parentSessionId: null, createdAt: 1, updatedAt: 1 },
            { id: "t1", personaId: "kai", projectDir: "/p", environment: "/p", title: "T1", state: "running", parentSessionId: "p", createdAt: 1, updatedAt: 3 },
            { id: "t2", personaId: "vera", projectDir: "/p", environment: "/p", title: "T2", state: "idle", parentSessionId: "p", createdAt: 1, updatedAt: 2 },
          ]}
          personaName={(id) => ({ ada: "Ada", kai: "Kai", vera: "Vera" } as Record<string, string>)[id] ?? id}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('data-persona="ada"');
    expect(html).toContain('data-persona="kai"');
    expect(html).toContain("from Ada");
  });

  test("vacío: environment sin sesiones avisa", async () => {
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

  test("blocked: chip con el título que espera", async () => {
    const { BlockedBy } = await import("./BlockedBy.tsx");
    const html = renderToStaticMarkup(<BlockedBy waitingOn={["Pantalla de login"]} />);
    expect(html).toContain('data-testid="card_blocked_by"');
    expect(html).toContain("Waiting for Pantalla de login");
  });
});

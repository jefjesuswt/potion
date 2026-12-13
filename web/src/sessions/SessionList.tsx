// Portada (MobileHome.kt, estilo Grok Bot, decisión 0020): arriba tú (Settings),
// la lupa que se alarga y «+»; las personas en grande; lo que te espera en
// píldoras; el environment; la fila de tareas de agentes y tus chats, los más
// recientes primero. El tablero, en el botón redondo de abajo a la derecha.
import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Menu, MenuOption } from "../kit/Menu.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { useBoard } from "../state/board.ts";
import { canDirectDone } from "../board/pipeline.ts";
import { PersonaBubble, SessionRow } from "../home/HomeRows.tsx";
import type { PersonaInfo, SessionSummary } from "./types.ts";
import { displayEnv, envOfSession, isAgentTask, isArchivedSession } from "./types.ts";
import { ENV_ALL, ENV_NONE, matchesEnv, useEnvironment } from "./environment.ts";
import { AgentTasksRow } from "./AgentTasks.tsx";
import { EnvSelector } from "./EnvSelector.tsx";
import "../home/home.css";

function matches(q: string, ...texts: Array<string | undefined>): boolean {
  const n = q.trim().toLowerCase();
  return !n || texts.some((t) => t?.toLowerCase().includes(n));
}

export function SessionList({
  sessions,
  loaded,
  error,
  personas,
  envChoice,
}: {
  sessions: SessionSummary[];
  loaded: boolean;
  error: string | null;
  personas?: PersonaInfo[];
  /** Solo tests: fija el environment sin pasar por el store (SSR usa snapshot). */
  envChoice?: string;
}): ReactElement {
  const stored = useEnvironment((s) => s.choice);
  const choice = envChoice ?? stored;
  const [filter, setFilter] = useState<"active" | "archived">("active");
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [plusOpen, setPlusOpen] = useState(false);
  const toConfirm = useBoard((s) => s.cards.filter(canDirectDone).length);
  const navigate = useNavigate();
  const people = personas ?? [];
  const byId = new Map(people.map((p) => [p.id, p]));

  const now = Date.now();
  const inEnv = sessions.filter((s) => matchesEnv(envOfSession(s), choice));
  const tasks = inEnv.filter(isAgentTask);
  const mine = inEnv.filter((s) => !isAgentTask(s));
  const archived = mine.filter((s) => isArchivedSession(s, now));
  const visible = (filter === "archived" ? archived : mine.filter((s) => !isArchivedSession(s, now)))
    .filter((s) => matches(query, s.title, s.preview, byId.get(s.personaId)?.name))
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const waiting = mine.filter((s) => s.state === "waiting_permission");
  // PersonaGroup.build: coordinador primero; luego por actividad reciente de tus chats.
  const lastActive = (id: string) => Math.max(0, ...mine.filter((s) => s.personaId === id).map((s) => s.updatedAt));
  const shownPersonas = people
    .filter((p) => matches(query, p.name))
    .map((p) => ({ p, coord: p.role === "coordinador" ? 0 : 1, at: lastActive(p.id) }))
    .sort((a, b) => a.coord - b.coord || b.at - a.at)
    .map((x) => x.p);
  const envs = sessions.map((s) => ({ env: envOfSession(s), updatedAt: s.updatedAt }));
  const choiceLabel =
    choice === ENV_ALL ? "All environments" : choice === ENV_NONE ? "No environment" : displayEnv(choice);
  const coordinator = people.find((p) => p.role === "coordinador") ?? people[0];

  return (
    <main data-testid="session_list" className="home">
      <div className="home-header">
        <IconButton label="Settings" size={44} fill="surface" testid="home_settings" onClick={() => navigate("/settings")}>
          <Icon name="user" size={20} />
        </IconButton>
        <div className={searching ? "home-search home-search--open" : "home-search"}>
          {searching ? (
            <>
              <span className="home-search__icon">
                <Icon name="search" size={20} />
              </span>
              <input
                autoFocus
                className="home-search__input"
                data-testid="home_search_input"
                aria-label="Search personas and sessions"
                placeholder="Search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && (setSearching(false), setQuery(""))}
              />
              <IconButton label="Close search" size={44} testid="home_search_close" onClick={() => (setSearching(false), setQuery(""))}>
                <Icon name="close" size={18} />
              </IconButton>
            </>
          ) : (
            <IconButton label="Search" size={44} fill="surface" testid="home_search" onClick={() => setSearching(true)}>
              <Icon name="search" size={20} />
            </IconButton>
          )}
        </div>
        {!searching && (
          <IconButton label="Routines" size={44} fill="surface" testid="home_routines" onClick={() => navigate("/routines")}>
            <Icon name="clock" size={20} />
          </IconButton>
        )}
        <div className="home-plus" data-menu-host="">
          <IconButton label="New" size={44} fill="surface" testid="home_new" aria-haspopup="listbox" aria-expanded={plusOpen} onClick={() => setPlusOpen((o) => !o)}>
            <Icon name="plus" size={20} />
          </IconButton>
          <Menu open={plusOpen} onClose={() => setPlusOpen(false)} label="New" align="end">
            {coordinator && (
              <MenuOption
                label={`New chat with ${coordinator.name}`}
                description="Same agent, clean context"
                testid="home_new_chat"
                onSelect={() => navigate(`/session/new?persona=${encodeURIComponent(coordinator.id)}`)}
              />
            )}
            <MenuOption label="New session" description="A local runtime without a persona" testid="home_new_loose" onSelect={() => navigate("/loose/new")} />
          </Menu>
        </div>
      </div>

      {!loaded ? (
        <p className="home-hint">Loading…</p>
      ) : error ? (
        <p className="home-hint home-hint--err" role="alert">
          Could not load your chats. {error}
        </p>
      ) : (
        <>
          {shownPersonas.length > 0 && (
            <div className="home-personas" data-testid="home_personas">
              {shownPersonas.map((p, i) => (
                <PersonaBubble key={p.id} persona={p} index={i} onClick={() => navigate(`/session/new?persona=${encodeURIComponent(p.id)}`)} />
              ))}
            </div>
          )}
          <div className="home-attention">
            <SegmentChip text="Sessions" role="button" testid="loose_sessions_nav" leading={<Icon name="terminal" size={16} />} onClick={() => navigate("/loose")} />
            {waiting.length > 0 && (
              <SegmentChip
                text="Permissions"
                role="button"
                testid="home_permissions"
                leading={<Icon name="shield" size={16} />}
                trailing={<Chip text={`${waiting.length} waiting`} tone="warn" />}
                onClick={() => navigate(`/session/${waiting[0]!.id}`)}
              />
            )}
          </div>
          <EnvSelector envs={envs} />
          <AgentTasksRow tasks={tasks} />
          {filter === "archived" && (
            <div className="home-filter" role="tablist">
              <SegmentChip text="Active" role="tab" testid="session_filter_active" onClick={() => setFilter("active")} />
              <SegmentChip text="Archived" role="tab" selected testid="session_filter_archived" onClick={() => setFilter("archived")} />
            </div>
          )}
          {visible.length === 0 && choice !== ENV_ALL ? (
            <EmptyHint text={`No sessions in ${choiceLabel}`} testid="env_empty" />
          ) : null}
          {visible.length === 0 && choice === ENV_ALL ? (
            <EmptyHint
              text={people.length === 0 ? "No personas yet." : query ? "Nothing matches your search." : "No chats yet. Tap a persona to start one."}
              testid="session_list_empty"
            />
          ) : null}
          <div className="home-rows">
            {visible.map((s) => (
              <SessionRow key={s.id} session={s} persona={byId.get(s.personaId)} now={now} onClick={() => navigate(`/session/${s.id}`)} />
            ))}
          </div>
          {filter === "active" && archived.length > 0 && (
            <button type="button" className="home-archived" data-testid="session_list_archived" onClick={() => setFilter("archived")}>
              <Icon name="folder" size={18} />
              <span>{`Stopped · ${archived.length} — Show archived`}</span>
              <Icon name="chevron-right" size={14} />
            </button>
          )}
        </>
      )}
      <button
        type="button"
        className="home-fab"
        data-testid="board_fab"
        aria-label={toConfirm > 0 ? `Open board, ${toConfirm} to confirm` : "Open board"}
        onClick={() => navigate("/board")}
      >
        <Icon name="board" size={24} />
        {toConfirm > 0 && <Chip text={String(toConfirm)} tone="ok" size="small" className="home-fab__badge" />}
      </button>
    </main>
  );
}


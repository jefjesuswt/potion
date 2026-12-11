// Lista de sesiones 1.3: tus chats + fila de tareas + archivadas plegadas +
// filtros + environments + sueltas. El chat (1.1) y el tablero (1.4) viven en
// sus rutas; aquí solo se enlaza a ellos.
import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import type { SessionSummary } from "./types.ts";
import {
  displayEnv,
  envOfSession,
  isAgentTask,
  isArchivedSession,
  relativeTime,
  stateLabel,
} from "./types.ts";
import { ENV_ALL, ENV_NONE, matchesEnv, useEnvironment } from "./environment.ts";
import { AgentTasksRow } from "./AgentTasks.tsx";
import { EnvSelector } from "./EnvSelector.tsx";
function personaNameOf(personas: { id: string; name: string }[], id: string): string {
  return personas.find((p) => p.id === id)?.name ?? id;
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
  personas?: { id: string; name: string }[];
  /** Solo tests: fija el environment sin pasar por el store (SSR usa snapshot). */
  envChoice?: string;
}): ReactElement {
  const stored = useEnvironment((s) => s.choice);
  const choice = envChoice ?? stored;
  const [filter, setFilter] = useState<"active" | "archived">("active");
  const navigate = useNavigate();
  const names = personas ?? [];

  if (!loaded) return <main data-testid="session_list">Loading…</main>;
  if (error) return <main data-testid="session_list">Error: {error}</main>;

  const now = Date.now();
  const inEnv = sessions.filter((s) => matchesEnv(envOfSession(s), choice));
  const tasks = inEnv.filter(isAgentTask);
  const mine = inEnv.filter((s) => !isAgentTask(s));
  const archived = mine.filter((s) => isArchivedSession(s, now));
  const visible = filter === "archived" ? archived : mine.filter((s) => !isArchivedSession(s, now));
  const envs = sessions.map((s) => ({ env: envOfSession(s), updatedAt: s.updatedAt }));
  const choiceLabel =
    choice === ENV_ALL ? "All environments" : choice === ENV_NONE ? "No environment" : displayEnv(choice);

  return (
    <main data-testid="session_list">
      <h1>Chats</h1>
      <EnvSelector envs={envs} />
      <AgentTasksRow tasks={tasks} personaName={(id) => personaNameOf(names, id)} />
      <Tabs
        tabs={[
          { id: "active", label: "Active", testid: "session_filter_active" },
          { id: "archived", label: "Archived", testid: "session_filter_archived" },
        ]}
        selected={filter}
        onSelect={(id) => setFilter(id as "active" | "archived")}
      />
      {filter === "active" && archived.length > 0 && (
        <Button variant="secondary" testid="session_list_archived" onClick={() => setFilter("archived")}>
          Stopped · {archived.length} — Show archived
        </Button>
      )}
      {visible.length === 0 && choice !== ENV_ALL ? (
        <p data-testid="env_empty">No sessions in {choiceLabel}</p>
      ) : null}
      {visible.length === 0 && choice === ENV_ALL ? (
        <EmptyState title="No sessions yet" testid="session_list_empty" />
      ) : null}
      {visible.map((s) => (
        <ListRow
          key={s.id}
          testid={`session_row_${s.id}`}
          title={s.title}
          subtitle={`${displayEnv(s.projectDir)} · ${relativeTime(s.updatedAt, now)} · ${stateLabel(s.state)}`}
          trailing={<Chip text={stateLabel(s.state)} tone={s.state === "error" ? "err" : "info"} />}
          onClick={() => navigate(`/session/${s.id}`)}
        />
      ))}
    </main>
  );
}

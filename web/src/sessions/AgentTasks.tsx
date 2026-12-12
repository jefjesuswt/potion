// Tareas de agentes (chats-de-agentes.md): fila fija sobre tus chats + lista
// aparte ordenada (primero las que esperan algo), con chips por persona.
import { useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { Icon } from "../kit/Icon.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import type { SessionSummary } from "./types.ts";
import { isAgentTask, runningCount, sortAgentTasks, starterOf, stateLabel, taskOrigin } from "./types.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

export function AgentTasksRow({ tasks }: { tasks: SessionSummary[]; personaName?: (id: string) => string }): ReactElement | null {
  if (tasks.length === 0) return null;
  const running = runningCount(tasks);
  // Fila fija como AgentTasksRow de Compose: icono de capas, título y cuántas corren.
  return (
    <Link data-testid="agent_tasks" to="/tasks" aria-label={`Agent tasks, ${running} running`} className="agent-tasks-row">
      <Icon name="layers" size={24} />
      <span className="agent-tasks-row__body">
        <span className="agent-tasks-row__title">Agent tasks</span>
        <span className="agent-tasks-row__sub">{running} running</span>
      </span>
    </Link>
  );
}

export function AgentTasksList({
  sessions,
  personaName,
}: {
  sessions: SessionSummary[];
  personaName: (id: string) => string;
}): ReactElement {
  const tasks = sortAgentTasks(sessions.filter(isAgentTask));
  const navigate = useNavigate();
  const [persona, setPersona] = useState<string | null>(null);
  const byId = new Map(sessions.map((s) => [s.id, s]));
  // El chip de una persona enseña sus tareas Y las que lanzó (chats-de-agentes 3).
  const launcherOf = (t: SessionSummary): string | undefined =>
    t.parentSessionId ? byId.get(t.parentSessionId)?.personaId : undefined;
  const personas = [...new Set(tasks.flatMap((t) => [t.personaId, launcherOf(t)].filter((p): p is string => !!p)))].sort();
  const visible = persona ? tasks.filter((t) => t.personaId === persona || launcherOf(t) === persona) : tasks;
  if (tasks.length === 0) return <EmptyState title="No agent tasks" testid="agent_tasks_empty" />;
  return (
    <main data-testid="agent_tasks_list">
      <ScreenHeader title="Agent tasks" back="/" />
      <Tabs
        testid="agent_tasks_personas"
        tabs={personas.map((p) => ({ id: p, label: personaName(p), testid: "agent_tasks_persona" }))}
        selected={persona ?? ""}
        onSelect={(id) => setPersona(persona === id ? null : id)}
      />
      {visible.map((t) => {
        const starter = starterOf(t);
        const parentPersonaId = t.parentSessionId ? byId.get(t.parentSessionId)?.personaId : undefined;
        const origin = starter === "agent" ? `from ${personaName(parentPersonaId ?? t.parentSessionId ?? "")}` : taskOrigin(starter);
        return (
          <ListRow
            key={t.id}
            testid={`session_row_${t.id}`}
            title={t.title}
            subtitle={`${origin} · ${stateLabel(t.state)}`}
            trailing={<Chip text={stateLabel(t.state)} tone={t.state === "waiting_permission" ? "warn" : "info"} />}
            onClick={() => navigate(`/session/${t.id}`)}
          />
        );
      })}
    </main>
  );
}

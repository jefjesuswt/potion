// Tareas de agentes (chats-de-agentes.md): fila fija sobre tus chats + lista
// aparte ordenada (primero las que esperan algo), con chips por persona.
import { useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Chip } from "../kit/Chip.tsx";
import { ListRow } from "../kit/ListRow.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import type { SessionSummary } from "./types.ts";
import { isAgentTask, runningCount, sortAgentTasks, starterOf, stateLabel, taskOrigin } from "./types.ts";

export function AgentTasksRow({ tasks, personaName }: { tasks: SessionSummary[]; personaName: (id: string) => string }): ReactElement | null {
  if (tasks.length === 0) return null;
  const running = runningCount(tasks);
  return (
    <Link data-testid="agent_tasks" to="/tasks" aria-label={`Agent tasks, ${running} running`}>
      Agent tasks <Badge count={running} label={`${running} running`} /> {running} running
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
      <h1>Agent tasks</h1>
      <div role="group" aria-label="Filter by persona">
        {personas.map((p) => (
          <button
            key={p}
            type="button"
            data-testid="agent_tasks_persona"
            data-persona={p}
            aria-pressed={persona === p}
            onClick={() => setPersona(persona === p ? null : p)}
          >
            {personaName(p)}
          </button>
        ))}
      </div>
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

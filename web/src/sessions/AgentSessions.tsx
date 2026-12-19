// Sesiones de agentes (chats-de-agentes.md), como AgentTasksScreen.kt (cliente congelado): la fila
// fija sobre tus chats y la lista aparte (primero las que esperan algo), con
// píldoras «All» + persona y filas con mascota, título, hora y
// «Persona · Estado · from X».
import { useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChipStrip } from "../kit/ChipStrip.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { clickOnKey } from "../kit/a11y.ts";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { listMascot, personaLook } from "../kit/mascot/look.ts";
import type { PersonaInfo, SessionSummary } from "./types.ts";
import { ago, isAgentSession, runningCount, sortAgentSessions, starterOf, stateTitle, sessionOrigin } from "./types.ts";
import "./sessions.css";

export function AgentSessionsRow({ sessions }: { sessions: SessionSummary[]; personaName?: (id: string) => string }): ReactElement | null {
  if (sessions.length === 0) return null;
  const running = runningCount(sessions);
  // Fila fija como AgentSessionsRow de Compose: icono de capas, título y cuántas corren.
  return (
    <Link data-testid="agent_sessions" to="/agent-sessions" aria-label={`Agent sessions, ${running} running`} className="agent-sessions-row">
      <Icon name="layers" size={24} />
      <span className="agent-sessions-row__body">
        <span className="agent-sessions-row__title">Agent sessions</span>
        <span className="agent-sessions-row__sub">{running} running</span>
      </span>
    </Link>
  );
}

/** Origen de una sesión: «from {persona del padre}», «Review», «Arena», «Debate» o «Routine». */
export function originOf(t: SessionSummary, byId: Map<string, SessionSummary>, personaName: (id: string) => string): string {
  const starter = starterOf(t);
  const parentPersona = t.parentSessionId ? byId.get(t.parentSessionId)?.personaId : undefined;
  if (starter === "agent") return parentPersona ? `from ${personaName(parentPersona)}` : "Agent";
  return sessionOrigin(starter);
}

export function AgentSessionsList({
  sessions,
  personaName,
  personas,
}: {
  sessions: SessionSummary[];
  personaName: (id: string) => string;
  /** Orden de las píldoras y aspecto de la mascota (como la lista de personas del hub). */
  personas?: PersonaInfo[];
}): ReactElement {
  const agentSessions = sortAgentSessions(sessions.filter(isAgentSession));
  const navigate = useNavigate();
  const [persona, setPersona] = useState<string | null>(null);
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const people = personas ?? [];
  const launcherOf = (t: SessionSummary): string | undefined =>
    t.parentSessionId ? byId.get(t.parentSessionId)?.personaId : undefined;
  // El chip de una persona enseña sus tareas Y las que lanzó (chats-de-agentes 3).
  const ids = new Set(agentSessions.flatMap((t) => [t.personaId, launcherOf(t)].filter((p): p is string => !!p)));
  const rank = (id: string): number => {
    const i = people.findIndex((p) => p.id === id);
    return i < 0 ? people.length : i;
  };
  const chips = [...ids].sort((a, b) => rank(a) - rank(b) || personaName(a).localeCompare(personaName(b)));
  const visible = persona ? agentSessions.filter((t) => t.personaId === persona || launcherOf(t) === persona) : agentSessions;
  const now = Date.now();
  return (
    <main data-testid="agent_sessions_list" className="screen agent-sessions">
      <ScreenHeader title="Agent sessions" back="/" backPhoneOnly />
      {agentSessions.length === 0 ? (
        <EmptyState title="No agent sessions" text="Sessions that agents or the hub start show up here." testid="agent_sessions_empty" />
      ) : (
        <>
          <ChipStrip label="Persona" testid="agent_sessions_personas">
            <SegmentChip text="All" role="tab" selected={persona === null} testid="agent_sessions_filter_all" onClick={() => setPersona(null)} />
            {chips.map((p) => (
              <SegmentChip
                key={p}
                text={personaName(p)}
                role="tab"
                selected={persona === p}
                testid="agent_sessions_persona"
                onClick={() => setPersona(persona === p ? null : p)}
              />
            ))}
          </ChipStrip>
          <div className="agent-session-rows">
            {visible.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                persona={people.find((p) => p.id === t.personaId)}
                name={personaName(t.personaId)}
                origin={originOf(t, byId, personaName)}
                time={ago(t.updatedAt, now)}
                onClick={() => navigate(`/session/${t.id}`)}
              />
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function TaskRow({
  task,
  persona,
  name,
  origin,
  time,
  onClick,
}: {
  task: SessionSummary;
  persona: PersonaInfo | undefined;
  name: string;
  origin: string;
  time: string;
  onClick: () => void;
}): ReactElement {
  const waiting = task.state === "waiting_permission";
  const sub = [name, waiting ? "Waiting for you" : stateTitle(task.state), origin].join(" · ");
  return (
    <div
      role="button"
      tabIndex={0}
      className="agent-session-row"
      data-testid={`agent_session_row_${task.id}`}
      data-state={task.state}
      onClick={onClick}
      onKeyDown={(e) => clickOnKey(e, onClick)}
    >
      <Mascot {...personaLook(persona ?? { id: task.personaId })} primary={false} state={listMascot(task.state)} size={44} label={name} />
      <span className="agent-session-row__body">
        <span className="agent-session-row__top">
          <span className="agent-session-row__title">{task.title}</span>
          <span className="agent-session-row__time">{time}</span>
        </span>
        <span className={waiting ? "agent-session-row__sub agent-session-row__sub--warn" : "agent-session-row__sub"}>{sub}</span>
      </span>
    </div>
  );
}

// Layout de 3 paneles + sidebar (Fase 1: sesiones 1.3; chat 1.1, tablero 1.4
// traen sus pantallas en sus tarjetas sin tocar las rutas de sesiones).
import { useEffect } from "react";
import { Link, Route, Routes, useParams } from "react-router-dom";
import { ConnectionBanner } from "../kit/ConnectionBanner.tsx";
import { KitPage } from "../kit/KitPage.tsx";
import { useConnection } from "../state/connection.ts";
import { SessionList } from "../sessions/SessionList.tsx";
import { SessionDetail } from "../sessions/SessionDetail.tsx";
import { AgentTasksList } from "../sessions/AgentTasks.tsx";
import { LooseDetail, LooseList, LooseNew } from "../sessions/LooseSessions.tsx";
import { useSessions } from "../sessions/store.ts";

function Placeholder({ title, testid }: { title: string; testid: string }) {
  return (
    <main data-testid={testid}>
      <h1>{title}</h1>
      <p>Web UI 0.1 skeleton — chat and board land in their Phase 1 cards.</p>
    </main>
  );
}

function CardRoute() {
  const { id } = useParams();
  return <Placeholder title={`Card ${id}`} testid="card_detail" />;
}

/** Las rutas de sesiones recargan el store al montar y cuando el WS conecta
 * (en navegación directa el primer reload puede correr sin socket: reintenta
 * al conectar si la lista sigue vacía). */
function useLoadSessions(): void {
  const reload = useSessions((s) => s.reload);
  const kind = useConnection((s) => s.kind);
  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (kind === "connected" && useSessions.getState().sessions.length === 0) void reload();
  }, [kind, reload]);
}

function SessionsRoute() {
  useLoadSessions();
  const { sessions, loose, loaded, error, personas } = useSessions();
  return <SessionList sessions={sessions} loose={loose} loaded={loaded} error={error} personas={personas} />;
}

function TasksRoute() {
  useLoadSessions();
  const { sessions, personas } = useSessions();
  const names = (id: string): string => personas.find((p) => p.id === id)?.name ?? id;
  return <AgentTasksList sessions={sessions} personaName={names} />;
}

function SessionDetailRoute() {
  useLoadSessions();
  const { id } = useParams();
  const { sessions, cards, nodes, personas } = useSessions();
  return (
    <SessionDetail
      session={sessions.find((s) => s.id === id) ?? null}
      sessions={sessions}
      cards={cards}
      nodes={nodes}
      personas={personas}
    />
  );
}

function LooseListRoute() {
  useLoadSessions();
  const { loose, looseSearched, nodes, loaded } = useSessions();
  return <LooseList loose={loose} looseSearched={looseSearched} nodes={nodes} loaded={loaded} />;
}

function LooseNewRoute() {
  useLoadSessions();
  const { nodes } = useSessions();
  return <LooseNew nodes={nodes} />;
}

function LooseDetailRoute() {
  useLoadSessions();
  const { runtime, id } = useParams();
  const { loose, nodes } = useSessions();
  const sessionId = id ? decodeURIComponent(id) : "";
  return (
    <LooseDetail
      session={(loose ?? []).find((s) => s.runtime === runtime && s.id === sessionId) ?? null}
      nodes={nodes}
    />
  );
}

export function App({ onRetry }: { onRetry: () => void }) {
  const status = useConnection();
  return (
    <div data-testid="app_shell">
      <nav data-testid="sidebar">
        <Link data-testid="nav_board" to="/board">
          Board
        </Link>{" "}
        <Link data-testid="nav_sessions" to="/">
          Sessions
        </Link>{" "}
        <Link data-testid="loose_sessions_nav" to="/loose">
          Machines
        </Link>
      </nav>
      <ConnectionBanner status={status} onRetry={onRetry} />
      <Routes>
        <Route path="/" element={<SessionsRoute />} />
        <Route path="/tasks" element={<TasksRoute />} />
        <Route path="/loose" element={<LooseListRoute />} />
        <Route path="/loose/new" element={<LooseNewRoute />} />
        <Route path="/loose/:runtime/:id" element={<LooseDetailRoute />} />
        <Route path="/board" element={<Placeholder title="Board" testid="board" />} />
        {import.meta.env.DEV && <Route path="/kit" element={<KitPage />} />}
        <Route path="/session/:id" element={<SessionDetailRoute />} />
        <Route path="/card/:id" element={<CardRoute />} />
        <Route path="*" element={<Placeholder title="Not found" testid="not_found" />} />
      </Routes>
    </div>
  );
}

// Layout de 3 paneles + sidebar (Fase 1: sesiones 1.3; chat 1.1, tablero 1.4
// traen sus pantallas en sus tarjetas sin tocar las rutas de sesiones).
import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Board } from "../board/Board.tsx";
import { CardDetail } from "../board/CardDetail.tsx";
import { ConnectionBanner } from "../kit/ConnectionBanner.tsx";
import { PairScreen } from "../pairing/PairScreen.tsx";
import { SettingsHub, SettingsIndex } from "../settings/Settings.tsx";
import { useHub } from "../client/context.tsx";
import { clearToken, exchangePin, isPinLike, saveToken, takeBootPairError, validateToken } from "../pairing/token-store.ts";
import { KitPage } from "../kit/KitPage.tsx";
import { RequestsPage } from "../requests/RequestsPage.tsx";
import { useConnection } from "../state/connection.ts";
import { SessionList } from "../sessions/SessionList.tsx";
import { SessionDetail } from "../sessions/SessionDetail.tsx";
import { ThreadView } from "../sessions/ThreadView.tsx";
import { AgentTasksList } from "../sessions/AgentTasks.tsx";
import { LooseDetail, LooseList, LooseNew } from "../sessions/LooseSessions.tsx";
import { useSessions } from "../sessions/store.ts";
import { isAgentTask } from "../sessions/types.ts";

function Placeholder({ title, testid }: { title: string; testid: string }) {
  return (
    <main data-testid={testid}>
      <h1>{title}</h1>
      <p>Web UI 0.1 skeleton — chat and board land in their Phase 1 cards.</p>
    </main>
  );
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
  const { sessions, loaded, error, personas } = useSessions();
  return <SessionList sessions={sessions} loaded={loaded} error={error} personas={personas} />;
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
  const session = sessions.find((s) => s.id === id) ?? null;
  // El hilo agente↔agente no es la sesión: las tareas con padre abren el
  // ThreadView (historial padre+hijo fusionados); el resto, el detalle.
  const parent =
    session && session.parentSessionId ? sessions.find((s) => s.id === session.parentSessionId) ?? null : null;
  if (session && session.parentSessionId && isAgentTask(session)) {
    return <ThreadView child={session} parent={parent} cards={cards} nodes={nodes} personas={personas} />;
  }
  return (
    <SessionDetail
      session={session}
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
  const { nodes, loose } = useSessions();
  return <LooseNew nodes={nodes} loose={loose} />;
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
  const client = useHub();
  const location = useLocation();
  const [phase, setPhase] = useState<"idle" | "validating" | "connecting">("idle");
  const [pairError, setPairError] = useState<string | null>(() => takeBootPairError());
  // Las galerías de dev (/kit, /requests) no usan el hub: se ven también sin
  // emparejar, como antes de la pantalla de emparejar (sus e2e levantan vite
  // dev sin token).
  const devTool =
    import.meta.env.DEV && (location.pathname === "/kit" || location.pathname.startsWith("/requests"));
  // Un token guardado que el hub rechaza no pinta nada guardado: se limpia
  // para que no pise al bueno; al conectar se muestra busy, no la app vacía.
  useEffect(() => {
    if (status.kind === "unauthorized") {
      setPhase("idle");
      setPairError("Token rejected (unauthorized)");
      void clearToken();
    } else if (status.kind === "connected") {
      setPhase("idle");
      setPairError(null);
    } else if (status.kind !== "connecting" && phase === "connecting") {
      setPhase("idle"); // se cayó al conectar: toca banner, no pair
    }
  }, [status, phase]);
  // Emparejar (emparejar.md): el secreto solo se guarda si el hub lo acepta
  // (hello efímero); si es malo, error claro y lo guardado no se toca. Con 6
  // dígitos primero se cambia el PIN por el token (POST /pair) y ese token
  // pasa por el mismo flujo; los errores del hub salen tal cual.
  const pair = (secret: string): void => {
    const t = secret.trim();
    if (!t || phase !== "idle") return;
    setPairError(null);
    setPhase("validating");
    const tokenOf = isPinLike(t) ? exchangePin(t).then((r) => r.token) : Promise.resolve(t);
    void tokenOf
      .then((tok) => validateToken(client.url, tok).then(() => tok))
      .then((tok) => saveToken(tok).then(() => tok))
      .then((tok) => {
        client.setToken(tok);
        setPhase("connecting");
        client.connect();
      })
      .catch((e) => {
        setPairError(e instanceof Error ? e.message : "Token rejected (unauthorized)");
        setPhase("idle");
      });
  };
  const unpair = (): void => {
    void clearToken().then(() => {
      client.setToken(null);
      client.connect();
    });
  };
  if ((status.kind === "unpaired" || status.kind === "unauthorized" || phase !== "idle") && !devTool) {
    return (
      <div data-testid="app_shell" className="app-shell">
        <PairScreen error={pairError} busy={phase !== "idle"} onPair={pair} />
      </div>
    );
  }
  return (
    <div data-testid="app_shell" className="app-shell">
      <nav data-testid="sidebar" className="sidebar-nav">
        <Link data-testid="nav_brand" to="/" className="sb-brand">
          Potion
        </Link>
        <NavLink data-testid="nav_sessions" to="/" end className="sb-link">
          Chats
        </NavLink>
        <NavLink data-testid="nav_board" to="/board" className="sb-link">
          Board
        </NavLink>
        <NavLink data-testid="loose_sessions_nav" to="/loose" className="sb-link">
          Sessions
        </NavLink>
        <NavLink data-testid="nav_settings" to="/settings" className="sb-link">
          Settings
        </NavLink>
      </nav>
      <div className="workspace">
      <ConnectionBanner status={status} onRetry={onRetry} />
      <Routes>
        <Route path="/settings" element={<SettingsIndex />} />
        <Route path="/settings/hub" element={<SettingsHub onUnpair={unpair} />} />
        <Route path="/" element={<SessionsRoute />} />
        <Route path="/tasks" element={<TasksRoute />} />
        <Route path="/loose" element={<LooseListRoute />} />
        <Route path="/loose/new" element={<LooseNewRoute />} />
        <Route path="/loose/:runtime/:id" element={<LooseDetailRoute />} />
        {import.meta.env.DEV && <Route path="/kit" element={<KitPage />} />}
        {import.meta.env.DEV && <Route path="/requests" element={<RequestsPage />} />}
        <Route path="/session/:id" element={<SessionDetailRoute />} />
        <Route path="/board" element={<Board />} />
        <Route path="/card/:id" element={<CardDetail />} />
        <Route path="*" element={<Placeholder title="Not found" testid="not_found" />} />
      </Routes>
      </div>
    </div>
  );
}

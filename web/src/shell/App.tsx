// Shell como Compose (PotionApp.kt): bajo 840 px la portada y cada pantalla a
// pantalla completa con su cabecera y atrás (PhoneLayout); desde 840 px, barra
// lateral + área principal (WideLayout). El ancho lo decide el CSS.
import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { Sidebar } from "./Sidebar.tsx";
import { useLoadSessions } from "./useLoadSessions.ts";
import "./shell.css";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { Board } from "../board/Board.tsx";
import { ArtifactsScreen } from "../artifacts/ArtifactsScreen.tsx";
import { ArtifactViewer } from "../artifacts/ArtifactViewer.tsx";
import { CardDetail } from "../board/CardDetail.tsx";
import { ConnectionBanner } from "../kit/ConnectionBanner.tsx";
import { PairScreen } from "../pairing/PairScreen.tsx";
import { SettingsHub, SettingsIndex } from "../settings/Settings.tsx";
import { NotificationsSection } from "../settings/Notifications.tsx";
import { SettingsGeneral } from "../settings/General.tsx";
import { SettingsChat } from "../settings/ChatSettings.tsx";
import { SettingsKnowledge } from "../settings/Knowledge.tsx";
import { LearningsScreen } from "../settings/Learnings.tsx";
import { PersonasSection } from "../persona/PersonasSection.tsx";
import { PersonaEditorScreen } from "../persona/PersonaEditor.tsx";
import { useHub } from "../client/context.tsx";
import type { PanelTab } from "../panel/AgentPanel.tsx";
import { clearToken, exchangePin, isPinLike, saveToken, takeBootPairError, validateToken } from "../pairing/token-store.ts";
import { KitPage } from "../kit/KitPage.tsx";
import { RequestsPage } from "../requests/RequestsPage.tsx";
import { useConnection } from "../state/connection.ts";
import { SessionList } from "../sessions/SessionList.tsx";
import { SessionDetail } from "../sessions/SessionDetail.tsx";
import { ThreadView } from "../sessions/ThreadView.tsx";
import { AgentSessionsList } from "../sessions/AgentSessions.tsx";
import { LooseDetail, LooseList, LooseNew } from "../sessions/LooseSessions.tsx";
import { useSessions } from "../sessions/store.ts";
import { isAgentSession } from "../sessions/types.ts";
import { RoutinesScreen } from "../routines/RoutinesScreen.tsx";

function Placeholder({ title, testid }: { title: string; testid: string }) {
  return (
    <main data-testid={testid}>
      <ScreenHeader title={title} back="/" />
      <p className="screen-hint">Page not found.</p>
    </main>
  );
}

function SessionsRoute() {
  useLoadSessions();
  const { sessions, loaded, error, personas } = useSessions();
  return <SessionList sessions={sessions} loaded={loaded} error={error} personas={personas} />;
}

function AgentSessionsRoute() {
  useLoadSessions();
  const { sessions, personas } = useSessions();
  const names = (id: string): string => personas.find((p) => p.id === id)?.name ?? id;
  return <AgentSessionsList sessions={sessions} personaName={names} personas={personas} />;
}

function SessionDetailRoute() {
  useLoadSessions();
  const { id } = useParams();
  const { panel } = (useLocation().state ?? {}) as { panel?: PanelTab };
  const { sessions, cards, nodes, personas } = useSessions();
  const session = sessions.find((s) => s.id === id) ?? null;
  // El hilo agente↔agente no es la sesión: las sesiones de agente con padre abren el
  // ThreadView (historial padre+hijo fusionados); el resto, el detalle.
  const parent =
    session && session.parentSessionId ? sessions.find((s) => s.id === session.parentSessionId) ?? null : null;
  if (session && session.parentSessionId && isAgentSession(session)) {
    return <ThreadView child={session} parent={parent} cards={cards} nodes={nodes} personas={personas} />;
  }
  return (
    <SessionDetail
      session={session}
      sessions={sessions}
      cards={cards}
      nodes={nodes}
      personas={personas}
      initialPanel={panel}
    />
  );
}

function LooseListRoute() {
  useLoadSessions();
  const { loose, looseSearched, looseError, nodes, loaded } = useSessions();
  return <LooseList loose={loose} looseSearched={looseSearched} nodes={nodes} loaded={loaded} error={looseError} />;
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
      setPairError("Token rejected");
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
        setPairError(e instanceof Error ? e.message : "Token rejected");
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
      <div data-testid="app_shell" className="app-shell app-shell--pair">
        <ConnectionBanner status={status} onRetry={onRetry} />
        <div className="workspace">
          <PairScreen error={pairError} busy={phase !== "idle"} onPair={pair} />
        </div>
      </div>
    );
  }
  return (
    <div data-testid="app_shell" className="app-shell">
      <Sidebar />
      <div className="workspace">
      <ConnectionBanner status={status} onRetry={onRetry} />
      <Routes>
        <Route path="/settings" element={<SettingsIndex />} />
        <Route path="/settings/hub" element={<SettingsHub onUnpair={unpair} />} />
        <Route path="/settings/notifications" element={<NotificationsSection />} />
        <Route path="/settings/general" element={<SettingsGeneral />} />
        <Route path="/settings/chat" element={<SettingsChat />} />
        <Route path="/settings/knowledge" element={<SettingsKnowledge />} />
        <Route path="/settings/learnings" element={<LearningsScreen />} />
        <Route path="/settings/personas" element={<PersonasSection />} />
        <Route path="/settings/personas/new" element={<PersonaEditorScreen />} />
        <Route path="/settings/personas/:id" element={<PersonaEditorScreen />} />
        <Route path="/" element={<SessionsRoute />} />
        <Route path="/agent-sessions" element={<AgentSessionsRoute />} />
        <Route path="/tasks" element={<Navigate to="/agent-sessions" replace />} />
        <Route path="/loose" element={<LooseListRoute />} />
        <Route path="/loose/new" element={<LooseNewRoute />} />
        <Route path="/loose/:runtime/:id" element={<LooseDetailRoute />} />
        {import.meta.env.DEV && <Route path="/kit" element={<KitPage />} />}
        {import.meta.env.DEV && <Route path="/requests" element={<RequestsPage />} />}
        <Route path="/session/:id" element={<SessionDetailRoute />} />
        <Route path="/board" element={<Board />} />
        <Route path="/routines" element={<RoutinesScreen />} />
        <Route path="/gallery" element={<ArtifactsScreen />} />
        <Route path="/gallery/view" element={<ArtifactViewer />} />
        <Route path="/card/:id" element={<CardDetail />} />
        <Route path="*" element={<Placeholder title="Not found" testid="not_found" />} />
      </Routes>
      </div>
    </div>
  );
}

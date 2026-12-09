// Layout de 3 paneles + sidebar (esqueleto Fase 0: solo conexión y rutas).
// Las rutas existen para que el fallback SPA de la Fase 0.2 tenga a dónde caer.
import { Link, Route, Routes, useParams } from "react-router-dom";
import { ConnectionBanner } from "../kit/ConnectionBanner.tsx";
import { KitPage } from "../kit/KitPage.tsx";
import { useConnection } from "../state/connection.ts";

function Placeholder({ title, testid }: { title: string; testid: string }) {
  return (
    <main data-testid={testid}>
      <h1>{title}</h1>
      <p>Web UI 0.1 skeleton — chat, sessions and board land in Phase 1.</p>
    </main>
  );
}

function showKit(): boolean {
  // Solo en dev; en el build de prod se abre con ?kit=1 (capturas E2E).
  if (import.meta.env.DEV) return true;
  return new URLSearchParams(window.location.search).has("kit");
}

function SessionRoute() {
  const { id } = useParams();
  return <Placeholder title={`Session ${id}`} testid="session_detail" />;
}

function CardRoute() {
  const { id } = useParams();
  return <Placeholder title={`Card ${id}`} testid="card_detail" />;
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
        </Link>
      </nav>
      <ConnectionBanner status={status} onRetry={onRetry} />
      <Routes>
        <Route path="/" element={<Placeholder title="Sessions" testid="session_list" />} />
        <Route path="/board" element={<Placeholder title="Board" testid="board" />} />
        {showKit() && <Route path="/kit" element={<KitPage />} />}
        <Route path="/session/:id" element={<SessionRoute />} />
        <Route path="/card/:id" element={<CardRoute />} />
        <Route path="*" element={<Placeholder title="Not found" testid="not_found" />} />
      </Routes>
    </div>
  );
}

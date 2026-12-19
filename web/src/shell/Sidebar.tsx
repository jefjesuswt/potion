// Barra lateral de escritorio (WideLayout + SidebarNav de Compose, ≥ 840 px):
// arriba la marca y «+», en medio tus chats recientes con su mascota y abajo las
// secciones con icono. En el móvil y la tableta no se pinta: la portada manda.
import type { ReactElement } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { Icon, type IconName } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { listMascot, personaLook } from "../kit/mascot/look.ts";
import { useSessions } from "../sessions/store.ts";
import { isAgentSession, relativeTime } from "../sessions/types.ts";
import { useLoadSessions } from "./useLoadSessions.ts";

const NAV: Array<{ to: string; label: string; icon: IconName; testid: string; end?: boolean }> = [
  { to: "/", label: "Chats", icon: "chat", testid: "nav_sessions", end: true },
  { to: "/board", label: "Board", icon: "board", testid: "nav_board" },
  { to: "/loose", label: "Sessions", icon: "terminal", testid: "nav_loose" },
  { to: "/routines", label: "Routines", icon: "clock", testid: "nav_routines" },
  { to: "/gallery", label: "Artifacts", icon: "file", testid: "nav_artifacts" },
  { to: "/settings", label: "Settings", icon: "settings", testid: "nav_settings" },
];

export function Sidebar(): ReactElement {
  useLoadSessions();
  const { sessions, personas } = useSessions();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const byId = new Map(personas.map((p) => [p.id, p]));
  const now = Date.now();
  const recent = sessions
    .filter((s) => !isAgentSession(s) && s.state !== "stopped")
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 30);
  return (
    <nav data-testid="sidebar" className="sidebar" aria-label="Main">
      <div className="sidebar__head">
        <NavLink data-testid="nav_brand" to="/" className="sidebar__brand">
          Potion
        </NavLink>
        <IconButton label="New session" size={38} fill="surface" testid="sidebar_new" onClick={() => navigate("/loose/new")}>
          <Icon name="plus" size={18} />
        </IconButton>
      </div>
      <div className="sidebar__list">
        {recent.map((s) => {
          const p = byId.get(s.personaId);
          return (
            <NavLink key={s.id} to={`/session/${s.id}`} className="sidebar__chat" data-testid={`sidebar_chat_${s.id}`}>
              <Mascot {...personaLook(p ?? { id: s.personaId })} primary={false} state={listMascot(s.state)} size={28} label={p?.name ?? s.personaId} />
              <span className="sidebar__chat-title">{s.title}</span>
              <span className="sidebar__chat-time">{relativeTime(s.updatedAt, now)}</span>
            </NavLink>
          );
        })}
      </div>
      <div className="sidebar__nav">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            data-testid={n.testid}
            className={({ isActive }) => (isActive || (n.to === "/board" && pathname.startsWith("/card/")) ? "sidebar__item sidebar__item--active" : "sidebar__item")}
          >
            <Icon name={n.icon} size={18} />
            <span>{n.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

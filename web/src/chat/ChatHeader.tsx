// Cabecera del chat (ChatHeader.kt de Compose): atrás redondo (solo móvil),
// mascota y nombre de la persona, «/» y la sesión con su menú de sesiones,
// el estado en texto apagado, detener (chat.md estado 1), el panel del agente y,
// solo en tareas de agente, «⋯» con «Annotate».
import { useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Menu, MenuOption } from "../kit/Menu.tsx";
import { Mascot, type MascotState } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import type { PersonaRef } from "./chatTypes.ts";

/** Estado como en Compose (SessionState.label). */
export function headerStateLabel(state: string): string {
  switch (state) {
    case "running": return "Working";
    case "starting": return "Starting";
    case "waiting_permission": return "Waiting for permission";
    case "queued": return "Queued";
    case "idle": return "Ready";
    case "stopped": return "Stopped";
    case "error": return "Error";
    default: return state;
  }
}

// Dentro del chat una sesión parada se ve como una lista: escribir la reanuda
// (chat.md estado 21). «Stopped» solo se ve en listas y en el menú de sesiones.
function mascotState(state: string): MascotState {
  if (state === "running" || state === "starting" || state === "waiting_permission" || state === "error") return state;
  return "idle";
}

/** El hub titula «Ada · plan fase 2»: la persona ya está al lado. */
export function sessionLabel(title: string): string {
  const i = title.indexOf(" · ");
  return (i >= 0 ? title.slice(i + 3) : title) || "Session";
}

export function ChatHeader({
  sessionId,
  title,
  state,
  persona,
  live,
  siblings,
  onStop,
  onAnnotate,
  panelOpen,
  onPanel,
}: {
  sessionId: string;
  title: string;
  state: string;
  persona: PersonaRef;
  live: boolean;
  siblings: Array<{ id: string; title: string; state: string }>;
  onStop: () => void;
  /** Solo en tareas de agente: anotar sin interrumpir (chats-de-agentes.md 8). */
  onAnnotate?: () => void;
  /** Panel del agente (panel-agente.md). */
  panelOpen: boolean;
  onPanel: () => void;
}): ReactElement {
  const nav = useNavigate();
  const [sessions, setSessions] = useState(false);
  const [more, setMore] = useState(false);
  const look = personaLook(persona);
  return (
    <header className="chat-header" data-testid="chat_header">
      <IconButton label="Back" size={38} testid="screen_back" className="chat-header__back kit-phone-only" onClick={() => nav("/")}>
        <Icon name="back" size={20} />
      </IconButton>
      <Mascot {...look} state={mascotState(state)} size={28} testid={`mascot_${persona.id}`} label={persona.name} />
      <span className="chat-header__persona">{persona.name}</span>
      <span className="chat-header__slash" aria-hidden="true">/</span>
      <div className="chat-header__session" data-menu-host="">
        <button
          type="button"
          className="chat-header__title"
          data-testid="chat_session_menu"
          aria-haspopup="listbox"
          aria-expanded={sessions}
          aria-label="Switch session"
          onClick={() => setSessions((o) => !o)}
        >
          <span className="chat-header__title-text">{sessionLabel(title)}</span>
          <Icon name="chevron-down" size={14} />
        </button>
        <Menu open={sessions} onClose={() => setSessions(false)} label={`${persona.name}'s sessions`}>
          {siblings.map((s) => (
            <MenuOption
              key={s.id}
              label={sessionLabel(s.title)}
              description={headerStateLabel(s.state)}
              selected={s.id === sessionId}
              onSelect={() => {
                setSessions(false);
                nav(`/session/${s.id}`);
              }}
            />
          ))}
          <MenuOption
            label="New session"
            description="Fresh context"
            testid="chat_new_session"
            onSelect={() => {
              setSessions(false);
              nav(`/session/new?persona=${encodeURIComponent(persona.id)}`);
            }}
          />
        </Menu>
      </div>
      <span className="chat-header__spacer" />
      {state === "queued" ? (
        <Chip text="Queued" tone="warn" size="small" testid="chat_state" />
      ) : state === "stopped" ? null : (
        <span className="chat-header__state" data-testid="chat_state" title={headerStateLabel(state)}>
          {headerStateLabel(state)}
        </span>
      )}
      {live && (
        <IconButton label="Stop session" testid="stop_session" size={38} onClick={onStop}>
          <span className="chat-header__stop" />
        </IconButton>
      )}
      <IconButton label="Agent panel" testid="open_agent_btn" size={38} active={panelOpen} onClick={onPanel}>
        <Icon name="panel" size={20} />
      </IconButton>
      {onAnnotate && (
        <div className="chat-header__more" data-menu-host="">
          <IconButton label="Chat options" testid="chat_more" size={38} aria-haspopup="listbox" onClick={() => setMore((o) => !o)}>
            <Icon name="more" size={20} />
          </IconButton>
          <Menu open={more} onClose={() => setMore(false)} label="Chat options" align="end">
            <MenuOption
              label="Annotate"
              description="Leave a note without interrupting"
              testid="thread_note_btn"
              onSelect={() => {
                setMore(false);
                onAnnotate();
              }}
            />
          </Menu>
        </div>
      )}
    </header>
  );
}

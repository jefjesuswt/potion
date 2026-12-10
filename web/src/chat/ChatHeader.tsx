// Cabecera del chat (docs/features/chat.md estados 1–2): persona y sesión
// activas con su estado; `stop_session` solo en sesiones vivas.
import type { ReactElement } from "react";
import { IconButton } from "../kit/IconButton.tsx";
import { Chip } from "../kit/Chip.tsx";
import { LIVE_STATES } from "./chatModel.ts";

const TONE: Record<string, "ok" | "info" | "warn" | "err" | "neutral"> = {
  running: "ok",
  idle: "info",
  starting: "info",
  queued: "warn",
  waiting_permission: "warn",
  stopped: "neutral",
  error: "err",
};

export function ChatHeader({
  persona,
  title,
  state,
  onStop,
}: {
  persona: string;
  title: string;
  state: string;
  onStop: () => void;
}): ReactElement {
  return (
    <header data-testid="chat_header" className="chat-header">
      <span data-testid="chat_persona" className="chat-persona">{persona}</span>
      <span data-testid="chat_title" className="chat-title">{title}</span>
      <Chip text={state} tone={TONE[state] ?? "neutral"} size="small" testid="chat_state" />
      {LIVE_STATES.has(state) && (
        <IconButton label="Stop session" testid="stop_session" size={32} onClick={onStop} className="chat-stop">
          ■
        </IconButton>
      )}
    </header>
  );
}

/** Sin sesión ni persona: el cuerpo invita a elegir (estado 2). */
export function ChatEmpty(): ReactElement {
  return (
    <main data-testid="chat_empty" className="chat-empty">
      <p>Pick a persona to start a chat or open a debate.</p>
    </main>
  );
}

// Detalle de sesión 1.3: cabecera (runtime/máquina/carpeta), chat completo
// (feed rico, compositor y pie de 1.1), steer, anotar (pendiente del hub) y
// notas del ciclo de vida.
import { useState, type ReactElement } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { displayEnv, envOfSession, isAgentTask } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy, ownerCard, pendingDeps } from "./BlockedBy.tsx";
import { ChatView } from "../chat/ChatView.tsx";
import { AgentNoticeRow } from "../chat/SystemMessages.tsx";
import { NewChat } from "../chat/NewChat.tsx";
import { LIVE_STATES } from "../chat/chatModel.ts";
import { sendErrorCode } from "../chat/send-error.ts";
import { useSessions } from "./store.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

export function SessionDetail({
  session,
  sessions,
  cards,
  nodes,
  personas,
}: {
  session: SessionSummary | null;
  sessions: SessionSummary[];
  cards: CardRef[];
  nodes: NodeInfo[] | null;
  personas?: { id: string; name: string }[];
}): ReactElement {
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
  const [draft, setDraft] = useState("");
  const [steerEcho, setSteerEcho] = useState<string | null>(null);
  const names = personas ?? [];
  const nav = useNavigate();
  const loc = useLocation();

  if (!session) {
    // Tocar una persona en la portada abre aquí su chat nuevo (?persona=id).
    const wanted = new URLSearchParams(loc.search).get("persona");
    const persona = names.find((p) => p.id === wanted) ?? names[0];
    const personaId = persona?.id;
    if (!personaId) return <main data-testid="session_detail">Session not found. <Link to="/" className="board-tile__title">Back</Link></main>;
    // Recientes por actividad, sin duplicados ni la carpeta interna de chats.
    const recents = [...new Map(
      [...sessions].sort((a, b) => b.updatedAt - a.updatedAt)
        .map((s) => s.projectDir)
        .filter((p) => p && !p.includes(".potion/chats"))
        .map((p) => [p, p] as const),
    ).keys()].slice(0, 5);
    return (
      <NewChat
        persona={persona!.name}
        recents={recents}
        home={recents[0] ?? ""}
        onList={async (path: string) => {
          const r = await hubRequest<{ entries: Array<{ name: string; path: string; isGit: boolean }> }>("fs.list", { path });
          return r.entries;
        }}
        onStart={(projectDir: string | null, text: string) => {
          void hubRequest<SessionSummary>("session.start", {
            personaId,
            ...(projectDir ? { projectDir } : {}),
            title: text.split("\n")[0].slice(0, 60),
            text,
          }).then((s) => {
            // La tienda aún no trae la recién creada (misma ruta, sin remontar):
            // se siembra para que el detalle abra directo, sin recarga.
            useSessions.setState((st) => ({ sessions: [s, ...st.sessions] }));
            nav(`/session/${s.id}`);
          });
        }}
      />
    );
  }

  const name = names.find((p) => p.id === session.personaId)?.name ?? session.personaId;
  const node = nodeOf(nodes, session.nodeId);
  const offline = node && !node.online;
  const stopped = session.state === "stopped";
  const card = ownerCard(cards, session.id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const deps = card ? pendingDeps(card, byId) : null;
  // Hilos de agentes lanzados desde aquí (chats-de-agentes.md): la fila de
  // aviso del chat humano abre el hilo del agente, no al revés.
  const threads = sessions.filter((s) => s.parentSessionId === session.id && isAgentTask(s));

  return (
    <main data-testid="session_detail">
      <ScreenHeader title={session.title} back="/" backPhoneOnly />
      <p>
        {name} · {session.runtime ?? "session"} · {displayEnv(session.projectDir)}
        {node ? ` · ${node.name}${offline ? " · offline" : ""}` : ""}
        {envOfSession(session) === null ? " · No environment" : ""}
      </p>
      {offline && <p data-testid="loose_offline_note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
      {stopped && <p data-testid="session_stopped_note">{name}&apos;s session stopped</p>}
      {deps && (deps.titles.length > 0 || deps.missing.length > 0) && (
        <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />
      )}
      {threads.map((t) => (
        <AgentNoticeRow
          key={t.id}
          text={t.title}
          from={{ kind: "agent", personaId: t.personaId, sessionId: t.id }}
          personas={names}
          cards={cards}
          ts={t.updatedAt}
          onOpenThread={(id) => nav(`/session/${id}`)}
        />
      ))}
      <ChatView session={session} personas={names} onSendError={setSendError} offline={!!offline} offlineName={node?.name ?? ""} />
      {/* Steer clásico en sesiones no vivas (contrato 1.3: thread_send_hint/btn). En vivas manda el compositor. */}
      {!LIVE_STATES.has(session.state) && (
        <>
          <input
            data-testid="thread_send_hint"
            className="kit-input"
            aria-label={`Write to ${name}`}
            placeholder={`Write to ${name}…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button
            variant="primary"
            testid="thread_send_btn"
            onClick={() => {
              const text = draft.trim();
              if (!text) return;
              setSendError(null);
              void hubRequest("session.send", { sessionId: session.id, text, mode: "steer" })
                .then(() => {
                  setSteerEcho(text);
                  setDraft("");
                })
                .catch((e: unknown) => {
                  const msg = e instanceof Error ? e.message : String(e);
                  setSendError({ code: sendErrorCode(msg), text: msg });
                });
            }}
          >
            Send
          </Button>
          {steerEcho && <p data-testid="thread_steer_msg">{steerEcho}</p>}
        </>
      )}
      <Button variant="ghost" testid="thread_note_btn" onClick={() => setSendError({ code: "thread_note_na", text: "Annotating needs the hub change (see notes)" })}>
        Annotate
      </Button>
      {sendError && <p data-testid={sendError.code}>{sendError.text}</p>}
    </main>
  );
}

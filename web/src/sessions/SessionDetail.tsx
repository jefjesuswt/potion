// Detalle de sesión 1.3: cabecera (runtime/máquina/carpeta), chat completo
// (feed rico, compositor y pie de 1.1), steer, anotar (pendiente del hub) y
// notas del ciclo de vida.
import { useState, type ReactElement } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { isAgentTask } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy, ownerCard, pendingDeps } from "./BlockedBy.tsx";
import { ChatView } from "../chat/ChatView.tsx";
import type { PersonaRef } from "../chat/chatTypes.ts";
import { AgentNoticeRow } from "../chat/SystemMessages.tsx";
import { NewChat } from "../chat/NewChat.tsx";
import { useSessions } from "./store.ts";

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
  personas?: PersonaRef[];
}): ReactElement {
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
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
  const siblings = sessions
    .filter((s) => s.personaId === session.personaId && !isAgentTask(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12);
  const hasNotes = offline || stopped || threads.length > 0 || (deps && (deps.titles.length > 0 || deps.missing.length > 0));

  return (
    <main data-testid="session_detail" className="chat-screen">
      <ChatView
        session={session}
        personas={names}
        siblings={siblings}
        sendErrorText={sendError}
        onSendError={setSendError}
        offline={!!offline}
        offlineName={node?.name ?? ""}
        notes={
          hasNotes ? (
            <div className="chat-notes">
              {offline && <p data-testid="loose_offline_note" className="chat-bottom__note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
              {stopped && <p data-testid="session_stopped_note" className="chat-bottom__note">{name}&apos;s session stopped · your next message resumes it</p>}
              {deps && (deps.titles.length > 0 || deps.missing.length > 0) && <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />}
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
            </div>
          ) : null
        }
      />
    </main>
  );
}

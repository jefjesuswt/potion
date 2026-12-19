// Detalle de sesión 1.3: cabecera (runtime/máquina/carpeta), chat completo
// (feed rico, compositor y pie de 1.1), steer, anotar (pendiente del hub) y
// notas del ciclo de vida.
import { useState, type ReactElement } from "react";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { isAgentSession } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy, ownerCard, pendingDeps } from "./BlockedBy.tsx";
import { ChatView } from "../chat/ChatView.tsx";
import type { PersonaRef } from "../chat/chatTypes.ts";
import type { PanelTab } from "../panel/AgentPanel.tsx";
import { NewSession } from "./NewSession.tsx";

export function SessionDetail({
  session,
  sessions,
  cards,
  nodes,
  personas,
  initialPanel,
}: {
  session: SessionSummary | null;
  sessions: SessionSummary[];
  cards: CardRef[];
  nodes: NodeInfo[] | null;
  personas?: PersonaRef[];
  initialPanel?: PanelTab | null;
}): ReactElement {
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
  const names = personas ?? [];

  // Tocar una persona en la portada abre aquí su chat nuevo (?persona=id).
  if (!session) return <NewSession sessions={sessions} personas={names} />;

  const name = names.find((p) => p.id === session.personaId)?.name ?? session.personaId;
  const node = nodeOf(nodes, session.nodeId);
  const offline = node && !node.online;
  const stopped = session.state === "stopped";
  const card = ownerCard(cards, session.id);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const deps = card ? pendingDeps(card, byId) : null;
  // Hilos de agentes lanzados desde aquí (chats-de-agentes.md): la fila de
  // aviso del chat humano abre el hilo del agente, no al revés.
  const threads = sessions.filter((s) => s.parentSessionId === session.id && isAgentSession(s));
  const siblings = sessions
    .filter((s) => s.personaId === session.personaId && !isAgentSession(s))
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 12);
  const hasNotes = offline || stopped || (deps && (deps.titles.length > 0 || deps.missing.length > 0));

  return (
    <main data-testid="session_detail" className="chat-screen">
      <ChatView
        session={session}
        personas={names}
        initialPanel={initialPanel}
        siblings={siblings}
        sendErrorText={sendError}
        onSendError={setSendError}
        offline={!!offline}
        offlineName={node?.name ?? ""}
        threads={threads}
        annotatable={isAgentSession(session)}
        notes={
          hasNotes ? (
            <div className="chat-notes">
              {offline && <p data-testid="loose_offline_note" className="chat-bottom__note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
              {stopped && <p data-testid="session_stopped_note" className="chat-bottom__note">{name}&apos;s session stopped · your next message resumes it</p>}
              {deps && (deps.titles.length > 0 || deps.missing.length > 0) && <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />}
            </div>
          ) : null
        }
      />
    </main>
  );
}

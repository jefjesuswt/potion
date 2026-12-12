// Hilo agente↔agente (chats-de-agentes.md): el aviso del chat humano abre
// ESTE hilo, no la sesión del hijo. Historial del padre + historial del hijo
// fusionados por fecha, steer al hijo (interrumpe) y anotar pendiente de hub.
import { useEffect, useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { displayEnv, envOfSession, starterOf, taskOrigin } from "./types.ts";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy, ownerCard, pendingDeps } from "./BlockedBy.tsx";
import { RichText } from "../chat/CardChips.tsx";
import { VerdictCard } from "../chat/SystemMessages.tsx";
import { parseVerdict } from "../chat/chatModel.ts";
import { sendErrorCode } from "../chat/send-error.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

export interface ThreadMessage {
  seq: number;
  ts: number;
  sessionId: string;
  author: string;
  text: string;
}

/** Fusiona historiales por (ts, seq): el hilo se lee como una conversación. */
export function mergeHistories(a: ThreadMessage[], b: ThreadMessage[]): ThreadMessage[] {
  return [...a, ...b].sort((x, y) => x.ts - y.ts || x.seq - y.seq);
}

interface StoredHistoryEvent {
  seq?: number;
  ts?: number;
  sessionId?: string;
  event?: { kind?: string; text?: string; message?: string; [k: string]: unknown };
  kind?: string;
  text?: string;
  message?: string;
  [k: string]: unknown;
}

function eventText(e: StoredHistoryEvent): string {
  const inner = e.event ?? e;
  if (typeof inner.text === "string") return inner.text;
  if (typeof inner.message === "string") return inner.message;
  return "";
}

export function toThreadMessages(
  sessionId: string,
  author: string,
  history: StoredHistoryEvent[] | null,
): ThreadMessage[] {
  if (!history) return [];
  return history.map((e, i) => ({
    seq: e.seq ?? i,
    ts: e.ts ?? 0,
    sessionId: e.sessionId ?? sessionId,
    author,
    text: eventText(e),
  })).filter((m) => m.text !== "");
}

export function ThreadView({
  child,
  parent,
  cards,
  nodes,
  personas,
}: {
  child: SessionSummary;
  parent: SessionSummary | null;
  cards: CardRef[];
  nodes: NodeInfo[] | null;
  personas?: { id: string; name: string }[];
}): ReactElement {
  const names = personas ?? [];
  const nameOf = (id: string): string => names.find((p) => p.id === id)?.name ?? id;
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [steerEcho, setSteerEcho] = useState<string | null>(null);
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
  const childName = nameOf(child.personaId);
  const node = nodeOf(nodes, child.nodeId);
  const offline = node && !node.online;
  const stopped = child.state === "stopped";
  const starter = starterOf(child);
  const origin = starter === "agent" && parent ? `from ${nameOf(parent.personaId)}` : taskOrigin(starter);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const card = ownerCard(cards, child.id);
  const deps = card ? pendingDeps(card, byId) : null;

  useEffect(() => {
    const one = (id: string, author: string) =>
      hubRequest<StoredHistoryEvent[]>("session.history", { sessionId: id, limit: 200 })
        .then((h) => toThreadMessages(id, author, Array.isArray(h) ? h : []))
        .catch(() => [] as ThreadMessage[]);
    void Promise.all([
      one(child.id, childName),
      ...(parent ? [one(parent.id, nameOf(parent.personaId))] : []),
    ]).then(([mine, theirs]) => setMessages(mergeHistories(mine, theirs ?? [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [child.id, parent?.id]);

  async function send(): Promise<void> {
    const text = draft.trim();
    if (!text) return;
    setSendError(null);
    try {
      await hubRequest("session.send", { sessionId: child.id, text, mode: "steer" });
      setSteerEcho(text);
      setDraft("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setSendError({ code: sendErrorCode(msg), text: msg });
    }
  }

  return (
    <main data-testid="thread_view">
      <ScreenHeader title={child.title} back="/tasks" />
      <p>
        {childName} · {child.runtime ?? "session"} · {displayEnv(child.projectDir)}
        {node ? ` · ${node.name}${offline ? " · offline" : ""}` : ""}
        {envOfSession(child) === null ? " · No environment" : ""} · {origin}
      </p>
      {parent && (
        <p>
          Thread with <Link to={`/session/${parent.id}`} className="board-tile__title">{parent.title}</Link>
        </p>
      )}
      {offline && <p data-testid="loose_offline_note">{node?.name} is offline. The conversation continues when it reconnects.</p>}
      {stopped && <p data-testid="session_stopped_note">{childName}&apos;s session stopped</p>}
      {deps && (deps.titles.length > 0 || deps.missing.length > 0) && (
        <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />
      )}
      {messages === null ? (
        <p>Loading…</p>
      ) : (
        messages.map((m, i) => {
          const cardList = cards.map((c) => ({ id: c.id, title: c.title, status: c.status }));
          const v = parseVerdict(m.text);
          return (
            <div key={i} data-testid="thread_message">
              <strong>{m.author}:</strong> <RichText text={v ? v.text : m.text} cards={cardList} />
              {v && <VerdictCard text={m.text} />}
            </div>
          );
        })
      )}
      {steerEcho && <p data-testid="thread_steer_msg">{steerEcho}</p>}
      {offline ? (
        <p data-testid="composer_offline_notice">{node?.name} is offline. The conversation continues when it reconnects.</p>
      ) : (
        <>
          <input
            data-testid="thread_send_hint"
            className="kit-input"
            aria-label={`Write to ${childName}`}
            placeholder={`Write to ${childName}…`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button variant="primary" testid="thread_send_btn" onClick={() => void send()}>
            Send
          </Button>
        </>
      )}
      <Button variant="ghost" testid="thread_note_btn" onClick={() => setSendError({ code: "thread_note_na", text: "Annotating needs the hub change (see notes)" })}>
        Annotate
      </Button>
      {sendError && <p data-testid={sendError.code}>{sendError.text}</p>}
    </main>
  );
}

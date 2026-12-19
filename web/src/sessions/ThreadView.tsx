// Hilo agente↔agente (chats-de-agentes.md 5 y 8): el aviso del chat humano
// y la lista de tareas abren ESTE hilo, no la sesión del hijo. Historial del
// padre + historial del hijo fusionados por fecha, con el aire del chat: lo
// que pide quien lanzó la sesión a la derecha, lo que responde el agente a la
// izquierda. Abajo, el compositor con «Annotate» (pendiente de hub) y «Send»
// (steer: interrumpe).
import { useEffect, useRef, useState, type ReactElement } from "react";
import { Link } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { EmptyHint } from "../kit/EmptyState.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import type { CardRef, NodeInfo, SessionSummary } from "./types.ts";
import { folderLabel, starterOf, stateTitle, sessionOrigin } from "./types.ts";
import { Transcript } from "./Transcript.tsx";
import "./sessions.css";
import { nodeOf } from "./store.ts";
import { hubRequest } from "../client/hub-request.ts";
import { BlockedBy, ownerCard, pendingDeps } from "./BlockedBy.tsx";
import { RichText } from "../chat/CardChips.tsx";
import { VerdictCard } from "../chat/SystemMessages.tsx";
import { parseVerdict } from "../chat/chatModel.ts";
import { sendErrorCode } from "../chat/send-error.ts";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { useSessionRequests } from "../chat/useSessionRequests.ts";
import { PermissionCards } from "../requests/PermissionCards.tsx";

export interface ThreadMessage {
  seq: number;
  ts: number;
  sessionId: string;
  author: string;
  text: string;
  /** Lo que se le pidió a esa sesión (su `user_message`): va a la derecha. */
  asked?: boolean;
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

/** Mensajes de una sesión del hilo. `asker` firma lo que se le pidió a esa
 * sesión (sus `user_message`): quien la lanzó; sin él, `author`. */
export function toThreadMessages(
  sessionId: string,
  author: string,
  history: StoredHistoryEvent[] | null,
  asker?: string,
): ThreadMessage[] {
  if (!history) return [];
  return history.map((e, i) => ({
    seq: e.seq ?? i,
    ts: e.ts ?? 0,
    sessionId: e.sessionId ?? sessionId,
    author: asker && (e.event ?? e).kind === "user_message" ? asker : author,
    asked: (e.event ?? e).kind === "user_message",
    text: eventText(e),
  })).filter((m) => m.text !== "");
}

/** Lo de la sesión padre y lo pedido al agente van a la derecha; lo que él responde, a la izquierda. */
export function threadSide(m: Pick<ThreadMessage, "sessionId" | "asked">, childId: string): "user" | "assistant" {
  return m.sessionId !== childId || m.asked ? "user" : "assistant";
}

/** Cuerpo de un mensaje del hilo: con veredicto, la prosa (los hallazgos del
 * revisor) con su texto rico y, debajo, la tarjeta PASS/FAIL/BLOCKED. */
export function ThreadBody({ text, cards }: { text: string; cards: Parameters<typeof RichText>[0]["cards"] }): ReactElement {
  const v = parseVerdict(text);
  if (!v) return <RichText text={text} cards={cards} />;
  return (
    <>
      {v.text && <RichText text={v.text} cards={cards} />}
      <VerdictCard text={JSON.stringify({ verdict: v.verdict, reason: v.reason })} />
    </>
  );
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
  const [steerEcho, setSteerEcho] = useState<string[]>([]);
  const [sendError, setSendError] = useState<{ code: string; text: string } | null>(null);
  const childName = nameOf(child.personaId);
  const parentName = parent ? nameOf(parent.personaId) : null;
  const node = nodeOf(nodes, child.nodeId);
  const offline = !!node && !node.online;
  const stopped = child.state === "stopped";
  const starter = starterOf(child);
  const origin = starter === "agent" && parentName ? `from ${parentName}` : sessionOrigin(starter);
  // Quién firma el encargo: el agente padre; sin padre, quien la lanzó
  // (Review, Arena, Debate, Routine) o tú.
  const asker = parentName ?? (starter === "you" ? "You" : starter === "agent" ? "Agent" : sessionOrigin(starter));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const card = ownerCard(cards, child.id);
  const deps = card ? pendingDeps(card, byId) : null;
  const cardList = cards.map((c) => ({ id: c.id, title: c.title, status: c.status }));
  // Lo que el agente espera de ti (tarjeta-de-peticion.md estado 3): al final
  // del hilo y a la vista, para responder en el mismo toque que abrió el hilo.
  const requests = useSessionRequests(child.id);
  const asks = useRef<HTMLDivElement>(null);
  const pending = requests.permissions.length;
  const loaded = messages !== null;
  // Solo al aparecer un permiso o al terminar de cargar el hilo: no persigue cada mensaje nuevo.
  useEffect(() => {
    if (pending > 0) asks.current?.scrollIntoView?.({ block: "end" });
  }, [pending, loaded]);

  useEffect(() => {
    const one = (id: string, author: string, asker?: string) =>
      hubRequest<StoredHistoryEvent[]>("session.history", { sessionId: id, limit: 200 })
        .then((h) => toThreadMessages(id, author, Array.isArray(h) ? h : [], asker))
        .catch(() => [] as ThreadMessage[]);
    void Promise.all([
      one(child.id, childName, asker),
      ...(parent ? [one(parent.id, nameOf(parent.personaId), "You")] : []),
    ]).then(([mine, theirs]) => setMessages(mergeHistories(mine, theirs ?? [])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [child.id, parent?.id]);

  async function send(): Promise<void> {
    const text = draft.trim();
    if (!text) return;
    setSendError(null);
    try {
      await hubRequest("session.send", { sessionId: child.id, text, mode: "steer" });
      setSteerEcho((e) => [...e, text]);
      setDraft("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setSendError({ code: sendErrorCode(msg), text: msg });
    }
  }

  const meta = [childName, stateTitle(child.state), origin, folderLabel(child.projectDir), node ? `${node.name}${offline ? " · offline" : ""}` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <main data-testid="thread_view" className="screen thread">
      <ScreenHeader title={child.title} back="/agent-sessions" backPhoneOnly subtitle={meta} />
      {parent && (
        <Link to={`/session/${parent.id}`} className="thread-parent" data-testid="thread_parent">
          <Icon name="chat" size={16} />
          <span className="thread-parent__text">
            Thread with <strong>{parent.title}</strong>
          </span>
          <Icon name="chevron-right" size={14} />
        </Link>
      )}
      <div className="thread__body">
        {deps && (deps.titles.length > 0 || deps.missing.length > 0) && (
          <div className="thread__note thread__note--warn">
            <BlockedBy waitingOn={deps.titles} unresolved={deps.missing} />
          </div>
        )}
        {messages === null ? (
          <Spinner text="Loading the thread…" />
        ) : messages.length === 0 && steerEcho.length === 0 ? (
          <EmptyHint text="No messages in this thread yet." />
        ) : (
          <Transcript
            items={[
              ...messages.map((m, i) => {
                return {
                  key: `${m.sessionId}:${m.seq}:${i}`,
                  role: threadSide(m, child.id),
                  author: m.author,
                  text: m.text,
                  body: <ThreadBody text={m.text} cards={cardList} />,
                  testid: "thread_message",
                };
              }),
              ...steerEcho.map((t, i) => ({ key: `steer-${i}`, role: "user" as const, author: "You", text: t, testid: "thread_steer_msg" })),
            ]}
          />
        )}
        {pending > 0 && (
          <div ref={asks} className="thread__asks" data-testid="thread_permissions">
            <PermissionCards permissions={requests.permissions} personas={names} onRespond={requests.respond} />
          </div>
        )}
        {stopped && (
          <p data-testid="session_stopped_note" className="thread__note">
            {childName}&apos;s session stopped
          </p>
        )}
      </div>
      <footer className="thread-composer">
        {offline && (
          <p data-testid="loose_offline_note" className="thread__note thread__note--warn">
            {node?.name} is offline. The conversation continues when it reconnects.
          </p>
        )}
        {sendError && (
          <p data-testid={sendError.code} className="thread__note thread__note--warn" role="status">
            {sendError.text}
          </p>
        )}
        {offline ? (
          <p data-testid="composer_offline_notice" className="thread__note">
            {node?.name} is offline. The conversation continues when it reconnects.
          </p>
        ) : (
          <div className="loose-composer thread-composer__box">
            <textarea
              data-testid="thread_send_hint"
              className="loose-composer__input"
              aria-label={`Write to ${childName}`}
              placeholder={`Write to ${childName}…`}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
          </div>
        )}
        <div className="thread-composer__actions">
          <Button
            variant="secondary"
            testid="thread_note_btn"
            onClick={() => setSendError({ code: "thread_note_na", text: "Annotating needs the hub change (see notes)" })}
          >
            <Icon name="edit" size={16} />
            Annotate
          </Button>
          {!offline && (
            <Button variant="primary" testid="thread_send_btn" disabled={!draft.trim()} onClick={() => void send()}>
              <Icon name="send" size={16} />
              Send
            </Button>
          )}
        </div>
      </footer>
    </main>
  );
}

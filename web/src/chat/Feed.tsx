// Transcripción del chat como Compose (TranscriptItems.kt): tu burbuja a la
// derecha (con «Queued» y «Send now» mientras el agente no la recibe), el
// texto del agente en markdown sin burbuja, herramientas plegables (agrupadas
// desde 3), mini cards de Potion, «Interrupted» o error al cortar el turno
// (el fin normal no sale: ruido), «X is thinking…» y lo que el agente te pide (preguntas
// en el sitio de su tool_use; pendientes y permisos al final). En tu chat los
// mensajes con `from` salen como filas «Ada replied →» (mensajes-del-sistema.md).
// Auto-scroll con `jump_to_latest` (chat.md estado 3).
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { MessageAttachments } from "./AttachmentThumb.tsx";
import { RichText } from "./CardChips.tsx";
import { Markdown } from "./Markdown.tsx";
import { AgentMessage, AgentNoticeGroup, AgentNoticeRow, PotionNotice, VerdictCard } from "./SystemMessages.tsx";
import { ToolGroup, ToolMiniCard, ToolRow } from "./ToolCalls.tsx";
import { parseVerdict, type CardRef } from "./chatModel.ts";
import { groupNotices, turnEndText, type FeedItem } from "./transcript.ts";
import { groupTools, miniCard } from "./toolView.ts";
import { QuestionCard } from "../requests/QuestionCard.tsx";
import { PermissionCards } from "../requests/PermissionCards.tsx";
import { interleaveFeed, splitQuestionSets } from "../requests/questionPlacement.ts";
import type { PersonaRef } from "./chatTypes.ts";
import type { SessionRequests } from "./useSessionRequests.ts";

export type { FeedItem } from "./transcript.ts";

function personaOf(personas: PersonaRef[], id: string): PersonaRef {
  return personas.find((p) => p.id === id) ?? { id, name: id };
}

function UserMessage({ item, cards, sessionId, onSendNow, sendingNow }: { item: FeedItem; cards: CardRef[]; sessionId: string; onSendNow?: () => void; sendingNow?: boolean }): ReactElement {
  const waiting = !!item.pending && !!onSendNow;
  return (
    <div className="msg-me" data-pending={waiting ? "true" : undefined}>
      {waiting && <Chip text="Queued" tone="warn" size="small" testid="user_message_queued" />}
      {item.mode === "interrupt" && <Chip text="Interrupt" tone="neutral" size="small" testid="user_message_interrupt" />}
      {item.attachments?.length ? <MessageAttachments sessionId={sessionId} files={item.attachments} /> : null}
      {/* Solo adjuntos: el hub guarda « » como texto; sin burbuja vacía. */}
      {(item.text.trim() || !item.attachments?.length) && (
        <div data-testid="user_message" className="chat-bubble chat-bubble--me chat-own">
          <RichText text={item.text} cards={cards} />
        </div>
      )}
      {waiting && (
        <Button variant="secondary" testid="user_message_send_now" className="msg-me__send-now" title="Interrupt the turn and deliver it now" disabled={sendingNow} onClick={onSendNow}>
          {sendingNow ? "Sending…" : "Send now"}
        </Button>
      )}
    </div>
  );
}

function AgentText({ item, cards }: { item: FeedItem; cards: CardRef[] }): ReactElement {
  // En streaming no se transforma el veredicto: solo el texto final.
  const v = item.streaming ? null : parseVerdict(item.text);
  return (
    <div data-testid="agent_text" className="msg-agent" data-streaming={item.streaming ? "true" : undefined}>
      {(v ? v.text : item.text) && <Markdown text={v ? v.text : item.text} cards={cards} />}
      {v && <VerdictCard text={item.text} />}
    </div>
  );
}

export function Feed({
  items,
  personas,
  cards,
  isLive,
  working,
  showAgent,
  ownChat,
  sessionId,
  personaId,
  requests,
  threads = [],
  onSendNow,
  sendingNow = false,
}: {
  items: FeedItem[];
  personas: PersonaRef[];
  cards: CardRef[];
  isLive: boolean;
  /** El agente está en un turno: «X is thinking…» si aún no escribe. */
  working: boolean;
  showAgent: boolean;
  ownChat: boolean;
  sessionId: string;
  personaId: string;
  requests?: SessionRequests;
  /** Hilos lanzados desde este chat: sus permisos salen aquí con el título del hilo. */
  threads?: { id: string; title: string }[];
  /** Con el agente en un turno: entrega ya lo que espera (interrumpe). Sin él no hay «Queued». */
  onSendNow?: () => void;
  /** Ya hay un «Send now» en marcha: el botón se apaga (un solo interrupt). */
  sendingNow?: boolean;
}): ReactElement {
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(true);
  const openThread = (id: string) => nav(`/session/${id}`);
  const persona = personaOf(personas, personaId);
  const look = personaLook(persona);

  const rows = useMemo(() => groupTools(ownChat && !showAgent ? groupNotices(items) : items), [items, ownChat, showAgent]);
  const toolIds = useMemo(() => new Set(items.filter((i) => i.toolUseId).map((i) => i.toolUseId!)), [items]);
  const placed = splitQuestionSets(sessionId, requests?.questions ?? [], toolIds);
  const entries = interleaveFeed(
    rows.map((r) => ({ key: r.key, ts: "tools" in r ? r.tools[0]!.ts : "group" in r ? r.group[0]!.ts : r.ts })),
    placed.history,
  );
  const byKey = new Map(rows.map((r) => [r.key, r] as const));
  const last = items[items.length - 1];
  // Esperando tu respuesta o un permiso no «piensa»: la tarjeta ya lo dice.
  const waitingOnYou = placed.trailing.length > 0 || (requests?.permissions.length ?? 0) > 0;
  const thinking = working && !waitingOnYou && !(last?.kind === "text" && last.streaming);

  useEffect(() => {
    if (stuck) ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [items, stuck, requests?.questions, requests?.permissions, requests?.childPermissions]);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  const question = (set: (typeof placed.trailing)[number]) => (
    <QuestionCard
      key={`q${set.id}`}
      set={set}
      personaName={persona.name}
      leading={<Mascot {...look} primary={false} state={set.status === "pending" ? "waiting_permission" : "idle"} size={40} />}
      onSubmit={(a) => requests?.answer(set.id, a)}
    />
  );

  const renderItem = (it: FeedItem): ReactNode => {
    if (it.from && ownChat && !showAgent)
      return <AgentNoticeRow key={it.key} text={it.text} from={it.from} personas={personas} cards={cards} ts={it.ts} onOpenThread={openThread} />;
    if (it.from?.kind === "potion") return <PotionNotice key={it.key} topic={it.from.topic} text={it.text} />;
    if (it.from?.kind === "agent") return <AgentMessage key={it.key} text={it.text} from={it.from} personas={personas} cards={cards} />;
    switch (it.kind) {
      case "user":
        return <UserMessage key={it.key} item={it} cards={cards} sessionId={sessionId} onSendNow={onSendNow} sendingNow={sendingNow} />;
      case "command":
        return (
          <div key={it.key} data-testid="command_line" className="msg-command">
            Ran {it.text.trim()}
          </div>
        );
      case "tool": {
        const inline = it.toolUseId ? placed.inline.get(it.toolUseId) : undefined;
        return (
          <div key={it.key} className="msg-tool">
            {it.tool && miniCard(it.tool) ? <ToolMiniCard item={it} live={isLive} /> : <ToolRow item={it} live={isLive} />}
            {inline && question(inline)}
          </div>
        );
      }
      case "turn_end":
        if (it.outcome !== "interrupted" && it.outcome !== "error") return null;
        return (
          <div key={it.key} className="msg-turn-end" data-testid="turn_end">
            {turnEndText(it.outcome, it.costUsd)}
          </div>
        );
      case "error":
        return (
          <div key={it.key} className="msg-error" data-testid="runtime_error" role="alert">
            Error: {it.text}
          </div>
        );
      default:
        return <AgentText key={it.key} item={it} cards={cards} />;
    }
  };

  return (
    <div data-testid="chat_feed_wrap" className="chat-feed-wrap">
      <div data-testid="chat_feed" className="chat-feed" ref={ref} onScroll={onScroll}>
        <div className="chat-feed__col">
          {entries.map((e) => {
            if (e.kind === "question") return question(e.set);
            const r = byKey.get(e.item.key)!;
            if ("tools" in r) return <ToolGroup key={r.key} tools={r.tools} live={isLive} />;
            if ("group" in r) {
              const first = r.group[0]!;
              return (
                <AgentNoticeGroup
                  key={r.key}
                  count={r.group.length}
                  sessionId={first.from?.sessionId ?? ""}
                  personas={personas}
                  personaId={first.from?.kind === "agent" ? first.from.personaId ?? undefined : undefined}
                  onOpenThread={openThread}
                />
              );
            }
            return renderItem(r);
          })}
          {thinking && (
            <div className="msg-thinking" data-testid="thinking_row" role="status">
              <Mascot {...look} primary={false} state="running" size={32} />
              <span>{persona.name} is thinking…</span>
            </div>
          )}
          {placed.trailing.map(question)}
          {requests && (
            <PermissionCards
              permissions={[...requests.permissions, ...requests.childPermissions]}
              personas={personas}
              threadTitle={(id) => (id === sessionId ? undefined : threads.find((t) => t.id === id)?.title)}
              onRespond={requests.respond}
            />
          )}
        </div>
      </div>
      {!stuck && (
        <IconButton
          label="Jump to latest"
          testid="jump_to_latest"
          size={40}
          fill="surface"
          className="chat-jump"
          onClick={() => {
            ref.current?.scrollTo({ top: ref.current.scrollHeight });
            setStuck(true);
          }}
        >
          {isLive && <span className="chat-jump__ring" data-testid="jump_to_latest_spinner" />}
          <Icon name="chevron-down" size={18} />
        </IconButton>
      )}
    </div>
  );
}

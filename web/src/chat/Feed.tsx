// Transcripción del chat: burbujas tuyas, `agent_message`, `potion_notice` y
// `verdict_card` (mensajes-del-sistema.md); en tu chat con el opt-in apagado
// los `from` salen como `agent_notice_row` / `agent_notice_group`.
// Auto-scroll con `jump_to_latest` (chat.md estado 3).
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { IconButton } from "../kit/IconButton.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { RichText } from "./CardChips.tsx";
import { AgentMessage, AgentNoticeGroup, AgentNoticeRow, PotionNotice, VerdictCard } from "./SystemMessages.tsx";
import { parseVerdict, type CardRef } from "./chatModel.ts";
import type { MessageFrom, PersonaSummary, SessionEventPayload } from "./chatTypes.ts";

export interface FeedItem {
  key: string;
  kind: "user" | "text" | "tool";
  text: string;
  mode?: string;
  from?: MessageFrom;
  ts: number;
}

export function eventsToItems(events: SessionEventPayload[]): FeedItem[] {
  const items: FeedItem[] = [];
  for (const e of events) {
    const ev = e.event;
    if (ev.kind === "text_delta") continue;
    if (ev.kind === "user_message") {
      items.push({ key: `u${e.seq}`, kind: "user", text: ev.text ?? "", mode: ev.mode, from: ev.from, ts: e.ts });
    } else if (ev.kind === "text" || ev.kind === "tool_result" || ev.kind === "tool_use") {
      const text = ev.kind === "text" ? (ev.text ?? "") : "";
      items.push({ key: `a${e.seq}`, kind: ev.kind === "text" ? "text" : "tool", text, ts: e.ts });
    }
  }
  return items;
}

/** Agrupa avisos seguidos del mismo hilo (mismo `sessionId`), como en nativos. */
export function groupNotices(items: FeedItem[]): Array<FeedItem | { key: string; group: FeedItem[] }> {
  const out: Array<FeedItem | { key: string; group: FeedItem[] }> = [];
  let run: FeedItem[] = [];
  const flush = () => {
    if (run.length >= 3) out.push({ key: `g${run[0].key}`, group: run });
    else out.push(...run);
    run = [];
  };
  for (const it of items) {
    const sid = it.from?.kind === "agent" ? it.from.sessionId : null;
    if (sid && run.length > 0 && run[0].from?.kind === "agent" && run[0].from.sessionId === sid) {
      run.push(it);
    } else {
      if (run.length) flush();
      if (sid) run = [it];
      else out.push(it);
    }
  }
  if (run.length) flush();
  return out;
}

export function Feed({
  items,
  personas,
  cards,
  isLive,
  showAgent,
  ownChat,
}: {
  items: FeedItem[];
  personas: PersonaSummary[];
  cards: CardRef[];
  isLive: boolean;
  showAgent: boolean;
  ownChat: boolean;
}): ReactElement {
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(true);
  const openThread = (sessionId: string) => nav(`/session/${sessionId}`);

  useEffect(() => {
    if (stuck) ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [items, stuck]);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setStuck(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  const rows = useMemo(() => (ownChat && !showAgent ? groupNotices(items) : items), [items, ownChat, showAgent]);

  return (
    <div data-testid="chat_feed_wrap" className="chat-feed-wrap">
      <div data-testid="chat_feed" className="chat-feed" ref={ref} onScroll={onScroll}>
        {rows.map((r) => {
          if ("group" in r) {
            const first = r.group[0];
            return <AgentNoticeGroup key={r.key} count={r.group.length} sessionId={first.from?.sessionId ?? ""} onOpenThread={openThread} />;
          }
          const it = r;
          if (it.from && ownChat && !showAgent) {
            return <AgentNoticeRow key={it.key} text={it.text} from={it.from} personas={personas} cards={cards} ts={it.ts} onOpenThread={openThread} />;
          }
          if (it.from?.kind === "potion") return <PotionNotice key={it.key} topic={it.from.topic} text={it.text} />;
          if (it.from?.kind === "agent") return <AgentMessage key={it.key} text={it.text} from={it.from} personas={personas} cards={cards} />;
          if (it.kind === "user")
            return (
              <div key={it.key} data-testid="user_message" className="chat-bubble chat-bubble--me chat-own">
                <RichText text={it.text} cards={cards} />
              </div>
            );
          if (parseVerdict(it.text)) return <VerdictCard key={it.key} text={it.text} />;
          if (it.kind === "tool")
            return (
              <details key={it.key} data-testid="tool_call" className="chat-tool">
                <summary>{it.text.split("\n")[0]}</summary>
                <pre>{it.text}</pre>
              </details>
            );
          return (
            <div key={it.key} data-testid="agent_text" className="chat-bubble chat-bubble--agent chat-other">
              <RichText text={it.text} cards={cards} />
            </div>
          );
        })}
      </div>
      {!stuck && (
        <IconButton
          label="Jump to latest"
          testid="jump_to_latest"
          className="chat-jump"
          size={44}
          fill="primary"
          onClick={() => {
            ref.current?.scrollTo({ top: ref.current.scrollHeight });
            setStuck(true);
          }}
        >
          ↓{isLive && <Spinner testid="jump_to_latest_spinner" />}
        </IconButton>
      )}
    </div>
  );
}

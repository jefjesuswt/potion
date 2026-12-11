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
import type { MessageFrom, PersonaRef, SessionEventPayload } from "./chatTypes.ts";

export interface FeedItem {
  key: string;
  kind: "user" | "text" | "tool";
  text: string;
  mode?: string;
  from?: MessageFrom;
  ts: number;
  toolUseId?: string;
  tool?: { name: string; summary: string; input?: unknown; output?: string; isError?: boolean };
}

export function eventsToItems(events: SessionEventPayload[]): FeedItem[] {
  const items: FeedItem[] = [];
  for (const e of events) {
    const ev = e.event;
    if (ev.kind === "text_delta") continue;
    if (ev.kind === "user_message") {
      items.push({ key: `u${e.seq}`, kind: "user", text: ev.text ?? "", mode: ev.mode, from: ev.from, ts: e.ts });
    } else if (ev.kind === "text") {
      items.push({ key: `a${e.seq}`, kind: "text", text: ev.text ?? "", ts: e.ts });
    } else if (ev.kind === "tool_use" || ev.kind === "tool_result") {
      // El resultado se pliega con su use por `toolUseId`, esté donde esté:
      // en paralelo el anterior inmediato puede ser otra llamada.
      if (ev.kind === "tool_result" && ev.toolUseId) {
        let owner: FeedItem | null = null;
        for (let n = items.length - 1; n >= 0; n--) {
          const it = items[n];
          if (it.kind === "tool" && it.toolUseId === ev.toolUseId) {
            owner = it;
            break;
          }
        }
        if (owner?.tool) {
          owner.tool.output = ev.output;
          owner.tool.isError = ev.isError;
          owner.text = toolSummary(owner.tool);
          continue;
        }
      }
      {
        const tool = { name: ev.name ?? "", summary: ev.summary ?? "", input: ev.input, output: ev.kind === "tool_result" ? ev.output : undefined, isError: ev.isError };
        items.push({ key: `a${e.seq}`, kind: "tool", text: toolSummary(tool), toolUseId: ev.toolUseId, tool, ts: e.ts });
      }
    }
  }
  return items;
}

/** Una línea por llamada: nombre + resumen (nunca el JSON crudo). */
function toolSummary(t: { name: string; summary: string }): string {
  const s = t.summary.trim().split("\n")[0];
  return s ? `${t.name} — ${s}` : t.name;
}

/** `input` como líneas `clave: valor` (nada de JSON crudo). */
export function toolInputLines(input: unknown): string[] {
  if (input === undefined || input === null) return [];
  if (typeof input === "string") return [input];
  if (typeof input !== "object" || Array.isArray(input)) return [String(input)];
  return Object.entries(input as Record<string, unknown>).map(([k, v]) =>
    typeof v === "string" ? `${k}: ${v}` : `${k}: ${JSON.stringify(v)}`,
  );
}

/** Agrupa avisos seguidos del mismo hilo (mismo `sessionId`), como en nativos:
 * cada hilo sale como una sola fila «Name replied →», abra o no el hilo. */
export function groupNotices(items: FeedItem[]): Array<FeedItem | { key: string; group: FeedItem[] }> {
  const out: Array<FeedItem | { key: string; group: FeedItem[] }> = [];
  let run: FeedItem[] = [];
  const flush = () => {
    if (run.length >= 2) out.push({ key: `g${run[0].key}`, group: run });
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
  personas: PersonaRef[];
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
            return <AgentNoticeGroup key={r.key} count={r.group.length} sessionId={first.from?.sessionId ?? ""} personas={personas} personaId={first.from?.kind === "agent" ? first.from.personaId ?? undefined : undefined} onOpenThread={openThread} />;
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
          if (it.kind === "tool" && it.tool)
            return (
              <details
                key={it.key}
                data-testid="tool_call"
                className={`chat-tool${it.tool.isError ? " chat-tool--error" : ""}`}
                data-tone={it.tool.isError ? "err" : "neutral"}
              >
                <summary>
                  <span data-testid="tool_call_icon" aria-hidden="true">
                    ⚙
                  </span>{" "}
                  <span data-testid="tool_call_name">{it.tool.name}</span>
                  {it.tool.summary && <span data-testid="tool_call_summary"> — {it.tool.summary.split("\n")[0]}</span>}
                  {it.tool.isError && <span data-testid="tool_call_error"> (error)</span>}
                </summary>
                {it.tool.input !== undefined &&
                  toolInputLines(it.tool.input).map((line, n) => (
                    <div key={n} data-testid="tool_call_input">
                      {line}
                    </div>
                  ))}
                {it.tool.output && <pre data-testid="tool_call_output">{it.tool.output}</pre>}
              </details>
            );
          if (it.kind === "tool")
            return (
              <details key={it.key} data-testid="tool_call" className="chat-tool">
                <summary>{it.text.split("\n")[0] || "Tool call"}</summary>
                {it.text && <pre>{it.text}</pre>}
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

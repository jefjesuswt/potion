// Avisos de Potion, mensajes de otros agentes y veredictos
// (mensajes-del-sistema.md): `potion_notice`, `agent_message`, `verdict_card`,
// `agent_notice_row` / `agent_notice_group` y el opt-in `show_agent_messages`.
import { useState, type ReactElement } from "react";
import "./chat.css";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { personaLook } from "../kit/mascot/look.ts";
import { Chip } from "../kit/Chip.tsx";
import { Card } from "../kit/Card.tsx";
import { RichText } from "./CardChips.tsx";
import {
  parseVerdict,
  potionNoticeText,
  potionTopicLabel,
  type CardRef,
} from "./chatModel.ts";
import type { MessageFrom, PersonaRef } from "./chatTypes.ts";

export function PotionNotice({ text, topic }: { text: string; topic?: string }): ReactElement {
  const [open, setOpen] = useState(false);
  const full = potionNoticeText(text);
  const first = full.split("\n")[0];
  return (
    <div
      data-testid="potion_notice"
      className="chat-notice"
      role="button"
      tabIndex={0}
      aria-expanded={open}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") setOpen(!open);
      }}
    >
      <Chip text={potionTopicLabel(topic)} size="small" testid="potion_notice_topic" />
      <span className="chat-notice__text">{open ? full : `${first}…`}</span>
    </div>
  );
}

function personaName(personas: PersonaRef[], id: string): string {
  return personas.find((p) => p.id === id)?.name ?? id;
}

function PersonaMascot({ personas, id, size }: { personas: PersonaRef[]; id: string; size: 20 | 24 }): ReactElement {
  const p = personas.find((x) => x.id === id) ?? { id };
  return <Mascot {...personaLook(p)} primary={false} state="idle" size={size} />;
}

export function AgentMessage({
  text,
  from,
  personas,
  cards,
}: {
  text: string;
  from: MessageFrom;
  personas: PersonaRef[];
  cards: CardRef[];
}): ReactElement {
  return (
    <div data-testid="agent_message" className="chat-agent">
      <div className="chat-agent__name">
        <PersonaMascot personas={personas} id={from.personaId ?? ""} size={20} />
        {personaName(personas, from.personaId ?? "")}
      </div>
      <div className="chat-bubble chat-bubble--agent">
        <RichText text={text} cards={cards} />
      </div>
    </div>
  );
}

export function VerdictCard({ text }: { text: string }): ReactElement | null {
  const v = parseVerdict(text);
  if (!v) return null;
  const tone = v.verdict === "PASS" ? "ok" : v.verdict === "FAIL" ? "err" : "warn";
  return (
    <div className="chat-verdict">
      {v.text && <div className="chat-bubble chat-bubble--agent">{v.text}</div>}
      <Card testid="verdict_card" tone="surface2">
        <Chip text={v.verdict} tone={tone} size="small" testid="verdict_chip" />
        {v.reason && <div className="chat-verdict__reason">{v.reason}</div>}
      </Card>
    </div>
  );
}

/** Fila de aviso en tu chat (estados 7–11): con enlace abre el hilo, sin enlace se despliega. */
export function AgentNoticeRow({
  text,
  from,
  personas,
  cards,
  ts,
  onOpenThread,
}: {
  text: string;
  from: MessageFrom;
  personas: PersonaRef[];
  cards: CardRef[];
  ts: number;
  onOpenThread: (sessionId: string) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const label =
    from.kind === "agent"
      ? `${personaName(personas, from.personaId ?? "")} replied →`
      : potionTopicLabel(from.topic);
  const first = potionNoticeText(text).split("\n")[0];
  const target = from.kind === "agent" ? from.sessionId : undefined;
  const time = new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div data-testid="agent_notice_row" className="chat-noticerow" role="listitem">
      <button
        type="button"
        className="chat-noticerow__btn"
        onClick={() => (target ? onOpenThread(target) : setOpen(!open))}
        aria-expanded={target ? undefined : open}
      >
        {from.kind === "agent" ? (
          <span className="chat-noticerow__mascot" aria-hidden="true">
            <PersonaMascot personas={personas} id={from.personaId ?? ""} size={24} />
          </span>
        ) : null}
        <span className={from.kind === "agent" ? "chat-noticerow__label" : "chat-noticerow__label chat-noticerow__label--chip"}>{label}</span>
        <span className="chat-noticerow__summary">{first}</span>
        <time className="chat-noticerow__time">{time}</time>
      </button>
      {!target && open && (
        <div className="chat-noticerow__detail">
          {from.kind === "agent" ? (
            <AgentMessage text={text} from={from} personas={personas} cards={cards} />
          ) : (
            <PotionNotice text={text} topic={from.topic} />
          )}
        </div>
      )}
    </div>
  );
}

export function AgentNoticeGroup({
  count,
  sessionId,
  personas,
  personaId,
  onOpenThread,
}: {
  count: number;
  sessionId: string;
  personas: PersonaRef[];
  personaId?: string;
  onOpenThread: (sessionId: string) => void;
}): ReactElement {
  const name = personaId ? personaName(personas, personaId) : "";
  const label = name ? `${name} replied →` : "Agent updates";
  return (
    <div data-testid="agent_notice_group" className="chat-noticerow" role="listitem">
      <button type="button" className="chat-noticerow__btn" onClick={() => onOpenThread(sessionId)}>
        {personaId && (
          <span className="chat-noticerow__mascot" aria-hidden="true">
            <PersonaMascot personas={personas} id={personaId} size={24} />
          </span>
        )}
        <span className="chat-noticerow__label">{label}</span>
        <span className="chat-noticerow__summary">{`${count} updates`}</span>
      </button>
    </div>
  );
}

/** Contenido con veredicto separado abajo (estado 5): devuelve texto limpio + tarjeta. */
export function TextWithVerdict({ text }: { text: string }): ReactElement {
  const v = parseVerdict(text);
  if (!v) return <span>{text}</span>;
  return (
    <>
      {v.text && <span>{v.text}</span>}
      <VerdictCard text={text} />
    </>
  );
}

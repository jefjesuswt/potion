// Hilos de agentes lanzados desde el chat (estado W5): antes iban encima del
// compositor. Una fila por agente y «N more» hacia la lista de sesiones de agentes.
import type { ReactElement } from "react";
import type { PersonaRef } from "../chat/chatTypes.ts";
import { threadsByAgent, type ThreadRef } from "../chat/threads.ts";
import { Icon } from "../kit/Icon.tsx";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { listMascot, personaLook } from "../kit/mascot/look.ts";
import { ago, stateTitle } from "../sessions/types.ts";
import { PanelCard, PanelSection } from "./PanelSection.tsx";

export function AgentThreads({
  threads,
  personas,
  now,
  onOpen,
  onMore,
}: {
  threads: ThreadRef[];
  personas: PersonaRef[];
  now: number;
  onOpen: (sessionId: string) => void;
  onMore: () => void;
}): ReactElement | null {
  if (threads.length === 0) return null;
  const { shown, more } = threadsByAgent(threads);
  return (
    <PanelSection title="Agent threads">
      <PanelCard>
        {shown.map((t) => <ThreadRow key={t.id} thread={t} personas={personas} now={now} testid={`agent_thread_${t.id}`} onOpen={onOpen} />)}
        {more > 0 && (
          <button type="button" className="panel-row panel-row--more" data-testid="agent_threads_more" onClick={onMore}>
            <span className="panel-row__body">{more} more</span>
            <Icon name="chevron-right" size={16} />
          </button>
        )}
      </PanelCard>
    </PanelSection>
  );
}

export function ThreadRow({
  thread: t,
  personas,
  now,
  testid,
  onOpen,
}: {
  thread: ThreadRef;
  personas: PersonaRef[];
  now: number;
  testid: string;
  onOpen: (sessionId: string) => void;
}): ReactElement {
  const persona = personas.find((p) => p.id === t.personaId);
  const warn = t.state === "waiting_permission";
  return (
    <button type="button" className="panel-row" data-testid={testid} data-state={t.state} onClick={() => onOpen(t.id)}>
      <Mascot {...personaLook(persona ?? { id: t.personaId })} primary={false} state={listMascot(t.state)} size={28} />
      <span className="panel-row__body">
        <span className="panel-row__label">{t.title}</span>
        <span className={warn ? "panel-row__detail panel-row__detail--warn" : "panel-row__detail"}>
          {persona?.name ?? t.personaId} · {stateTitle(t.state)}
        </span>
      </span>
      <span className="panel-row__time">{ago(t.updatedAt, now)}</span>
    </button>
  );
}

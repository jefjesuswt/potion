// Piezas de la portada (MobileHome.kt): la persona en grande de la fila de
// arriba y la fila de una sesión con su mascota, título, vista previa y hora.
import type { ReactElement } from "react";
import { Mascot } from "../kit/mascot/Mascot.tsx";
import { listMascot, personaLook } from "../kit/mascot/look.ts";
import type { PersonaInfo, SessionSummary } from "../sessions/types.ts";
import { relativeTime, stateLabel } from "../sessions/types.ts";
import { clickOnKey } from "../kit/a11y.ts";

/** Persona arriba: duerme (lo que hace se ve en la lista); tocarla abre un chat nuevo. */
export function PersonaBubble({ persona, index, onClick }: { persona: PersonaInfo; index: number; onClick: () => void }): ReactElement {
  const look = personaLook(persona);
  return (
    <button
      type="button"
      className="home-persona"
      data-testid={`persona_row-${index}`}
      aria-label={`New chat with ${persona.name}`}
      onClick={onClick}
    >
      <Mascot {...look} state="sleeping" size={72} label={persona.name} testid={`mascot_${persona.id}`} />
      <span className="home-persona__name">{persona.name}</span>
    </button>
  );
}

/** Vista previa bajo el título: el comienzo del último mensaje o, si no hay, el estado. */
export function rowPreview(s: SessionSummary, name: string): string {
  if (s.state === "queued") return "Queued · Starts when a slot frees up";
  const text = (s.preview ?? "").replace(/[`*_#>]/g, "").replace(/\s+/g, " ").trim();
  return text || `${name} · ${stateLabel(s.state)}`;
}

export function SessionRow({
  session,
  persona,
  now,
  selected = false,
  onClick,
}: {
  session: SessionSummary;
  persona: PersonaInfo | undefined;
  now: number;
  selected?: boolean;
  onClick: () => void;
}): ReactElement {
  const name = persona?.name ?? session.personaId;
  const waiting = session.state === "waiting_permission";
  const warn = waiting || session.state === "queued";
  return (
    <div
      role="button"
      tabIndex={0}
      className={selected ? "home-row home-row--selected" : "home-row"}
      data-testid={`session_row_${session.id}`}
      data-state={session.state}
      onClick={onClick}
      onKeyDown={(e) => clickOnKey(e, onClick)}
    >
      <Mascot {...personaLook(persona ?? { id: session.personaId })} primary={false} state={listMascot(session.state)} size={44} label={name} />
      <span className="home-row__body">
        <span className="home-row__top">
          <span className="home-row__title">{session.title}</span>
          <span className="home-row__time">{relativeTime(session.updatedAt, now)}</span>
        </span>
        <span className={warn ? "home-row__preview home-row__preview--warn" : "home-row__preview"}>
          {waiting ? `${name} · Waiting for permission` : rowPreview(session, name)}
        </span>
      </span>
    </div>
  );
}

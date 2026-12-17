// Secciones del detalle (CardSections.kt): feedback loop Build → Verify →
// Review → Done con el historial de intentos, feature map con lo comprobado
// por tipo de evidencia y la evidencia en rejilla de tres.
import type { ReactElement, ReactNode } from "react";
import { Icon } from "../kit/Icon.tsx";
import { attemptHistory, evidenceIcon, loopSteps } from "./loop.ts";
import type { Card, Evidence, PersonaSummary } from "./types.ts";

export function GroupCard({ children, testid, className }: { children: ReactNode; testid?: string; className?: string }): ReactElement {
  return (
    <section data-testid={testid} className={["board-group", className].filter(Boolean).join(" ")}>
      {children}
    </section>
  );
}

export function SectionLabel({ children }: { children: ReactNode }): ReactElement {
  return <h3 className="board-section-label">{children}</h3>;
}

/** Título pequeño de sección sin tarjeta (BoardBits.SectionTitle). */
export function SectionTitle({ title, children, testid }: { title: string; children: ReactNode; testid?: string }): ReactElement {
  return (
    <section className="board-section-title" data-testid={testid} aria-label={title}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export const fileName = (e: Evidence) => e.path.split("/").pop() ?? e.path;

export function FeedbackLoopCard({ card, personas }: { card: Card; personas: PersonaSummary[] }): ReactElement {
  return (
    <GroupCard testid="feedback_loop">
      <SectionLabel>Feedback loop</SectionLabel>
      <ol className="board-loop">
        {loopSteps(card).map((s, i) => (
          <li key={s.stage} className={`board-loop__step board-loop__step--${s.state}`} aria-label={`${s.stage}: ${s.state}`}>
            <span className="board-loop__badge">{s.state === "done" ? <Icon name="check" size={16} /> : s.state === "failed" ? <Icon name="close" size={18} /> : i + 1}</span>
            <span className="board-loop__label">{s.stage}</span>
          </li>
        ))}
      </ol>
      <p className="board-muted">{attemptHistory(card, personas) ?? "No verdict yet. Another session reviews the evidence and gives PASS or FAIL."}</p>
    </GroupCard>
  );
}

export function FeatureMapCard({ card }: { card: Card }): ReactElement {
  const byKind = new Map<string, Evidence[]>();
  for (const e of card.evidence) byKind.set(e.kind, [...(byKind.get(e.kind) ?? []), e]);
  return (
    <GroupCard testid="feature_map">
      <div className="board-group__head">
        <SectionLabel>Feature map</SectionLabel>
        <span className={card.feature ? "board-feature-name" : "board-muted"}>{card.feature || "none"}</span>
      </div>
      {byKind.size === 0 && <p className="board-muted">Nothing verified yet.</p>}
      {[...byKind.entries()].map(([kind, list]) => (
        <div key={kind} className="board-map-row">
          <span className="board-map-row__check">
            <Icon name="check" size={12} />
          </span>
          <span className="board-map-row__files">{list.map(fileName).join(", ")}</span>
          <span className="board-muted">{kind}</span>
        </div>
      ))}
    </GroupCard>
  );
}

export function EvidenceGrid({ card, onOpen }: { card: Card; onOpen: (id: string) => void }): ReactElement {
  return (
    <div className="board-evidence">
      <h3 className="board-section-label board-evidence__label">Evidence · {card.evidence.length}</h3>
      {card.evidence.length === 0 && <p className="board-muted">No evidence. Verified needs some.</p>}
      {card.evidence.length > 0 && (
        <ul className="board-evidence__grid">
          {card.evidence.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                data-testid="ev_file_row"
                aria-haspopup="dialog"
                className="board-evidence__tile"
                onClick={(ev) => {
                  // Safari no enfoca un botón al tocarlo: sin esto el visor no sabría a dónde volver.
                  ev.currentTarget.focus();
                  onOpen(e.id);
                }}
              >
                <Icon name={evidenceIcon(e.path)} size={18} />
                <span className="board-evidence__kind">{e.kind}</span>
                <span className="board-evidence__name">{fileName(e)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

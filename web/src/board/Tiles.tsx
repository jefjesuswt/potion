// Tiles del tablero (BoardTile.kt): título + pastilla de estado, «te
// necesita», feature map, tira del pipeline, resumen de gates y abajo las
// mascotas con la línea del loop. Toda la tarjeta abre el detalle.
import { type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chip } from "../kit/Chip.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { clickOnKey } from "../kit/a11y.ts";
import { Assignees, ownerMascot } from "./Assignees.tsx";
import { GateSummaryLine } from "./Gates.tsx";
import { PipelineStrip } from "./PipelineStrip.tsx";
import { loopSummary, statusTone } from "./loop.ts";
import { needsYou } from "./pipeline.ts";
import { STATUS_LABEL, type Card, type PersonaSummary, type SessionSummary } from "./types.ts";
import "./board.css";

const NEED_LABEL = { confirm: "Confirm it's done", permission: "Permission pending", question: "Question for you" } as const;

export function CardList({
  cards,
  sessions,
  personas,
  selected,
  onSelect,
  selectable = false,
}: {
  cards: Card[];
  sessions: SessionSummary[];
  personas: PersonaSummary[];
  selected: string[];
  onSelect: (s: string[]) => void;
  selectable?: boolean;
}): ReactElement {
  if (cards.length === 0) return <EmptyState title="Nothing here" text="No cards in this view." testid="board_empty" />;
  return (
    <ul className="board-list">
      {cards.map((c) => (
        <li key={c.id}>
          <CardTile card={c} sessions={sessions} personas={personas} selected={selected} onSelect={onSelect} selectable={selectable} />
        </li>
      ))}
    </ul>
  );
}

function CardTile({
  card,
  sessions,
  personas,
  selected,
  onSelect,
  selectable,
}: {
  card: Card;
  sessions: SessionSummary[];
  personas: PersonaSummary[];
  selected: string[];
  onSelect: (s: string[]) => void;
  selectable: boolean;
}): ReactElement {
  const need = needsYou(card, sessions);
  const checked = selected.includes(card.id);
  const navigate = useNavigate();
  const short = card.id.slice(0, 8);
  const owner = sessions.find((s) => s.id === card.ownerSessionId);
  const ids = [...new Set([...card.assignees, ...(owner ? [owner.personaId] : [])])];
  const open = () => navigate(`/card/${card.id}`);
  const canSelect = selectable && (card.status === "done" || card.status === "verified");
  return (
    <div
      data-testid={`card_tile_${short}`}
      data-needs-you={need ?? ""}
      data-selected={checked}
      className={["board-tile", need ? "board-tile--needs-you" : "", checked ? "board-tile--selected" : ""].filter(Boolean).join(" ")}
      role="button"
      tabIndex={0}
      aria-label={`Open ${card.title}`}
      onClick={open}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget) clickOnKey(e, open);
      }}
    >
      <div className="board-tile__head">
        {canSelect && (
          <button
            type="button"
            role="checkbox"
            aria-checked={checked}
            aria-label={`Select ${card.title}`}
            data-testid="board_multiselect"
            className="board-check"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(checked ? selected.filter((s) => s !== card.id) : [...selected, card.id]);
            }}
          >
            {checked && <Icon name="check" size={14} />}
          </button>
        )}
        <Link data-testid={`card_open_${short}`} className="board-tile__name" to={`/card/${card.id}`} onClick={(e) => e.stopPropagation()}>
          {card.title}
        </Link>
        <Chip text={STATUS_LABEL[card.status] ?? card.status} tone={statusTone(card.status)} testid="card_status" />
      </div>
      {need && <Chip text={NEED_LABEL[need]} tone="warn" size="small" testid="card_needs_you" className="board-tile__need" />}
      {card.feature && (
        <span className="board-tile__feature" data-testid="card_feature">
          <Icon name="map" size={14} />
          <span>{card.feature}</span>
        </span>
      )}
      <PipelineStrip
        card={card}
        sessions={sessions}
        onOpenBuild={() => (card.ownerSessionId ? navigate(`/session/${card.ownerSessionId}`) : open())}
        onOpenDetail={open}
      />
      <GateSummaryLine card={card} />
      <div className="board-tile__foot">
        {ids.length > 0 && <Assignees ids={ids} personas={personas} showNames={false} states={owner ? { [owner.personaId]: ownerMascot(owner.state) } : {}} />}
        <span
          data-testid="card_loop"
          className={["board-tile__loop", ids.length > 0 ? "board-tile__loop--end" : "", card.blockedReason ? "board-tile__loop--warn" : ""].filter(Boolean).join(" ")}
        >
          {loopSummary(card, personas)}
        </span>
      </div>
    </div>
  );
}

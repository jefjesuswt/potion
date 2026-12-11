// Tiles del tablero: lista + tarjeta con tira del pipeline y resumen de gates.
import { type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Card as KitCard, Chip } from "../kit/index.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { useBoard } from "../state/board.ts";
import { GateSummaryLine } from "./Gates.tsx";
import { PipelineStrip } from "./PipelineStrip.tsx";
import { needsYou } from "./pipeline.ts";
import type { Card } from "./types.ts";
import { STATUS_LABEL } from "./types.ts";
import "./board.css";

export function CardList({
  cards,
  sessions,
  selected,
  onSelect,
}: {
  cards: Card[];
  sessions: ReturnType<typeof useBoard.getState>["sessions"];
  selected: string[];
  onSelect: (s: string[]) => void;
}): ReactElement {
  if (cards.length === 0) return <EmptyState title="Nothing here" text="No cards in this view." testid="board_empty" />;
  return (
    <ul className="board-list">
      {cards.map((c) => (
        <CardTile key={c.id} card={c} sessions={sessions} selected={selected} onSelect={onSelect} />
      ))}
    </ul>
  );
}

function CardTile({
  card,
  sessions,
  selected,
  onSelect,
}: {
  card: Card;
  sessions: ReturnType<typeof useBoard.getState>["sessions"];
  selected: string[];
  onSelect: (s: string[]) => void;
}): ReactElement {
  const need = needsYou(card, sessions);
  const checked = selected.includes(card.id);
  const navigate = useNavigate();
  return (
    <li>
      <KitCard
        testid={`card_tile_${card.id.slice(0, 8)}`}
        data-needs-you={need ?? ""}
        className={need ? "board-tile--needs-you" : ""}
      >
        {(card.status === "done" || card.status === "verified") && (
          <input
            type="checkbox"
            data-testid="board_multiselect"
            aria-label={`Select ${card.title}`}
            checked={checked}
            onChange={() => onSelect(checked ? selected.filter((s) => s !== card.id) : [...selected, card.id])}
          />
        )}
        <Link data-testid={`card_open_${card.id.slice(0, 8)}`} className="board-tile__title" to={`/card/${card.id}`}>
          {card.title}
        </Link>{" "}
        <Chip text={STATUS_LABEL[card.status] ?? card.status} tone={toneOf(card.status)} size="small" testid="card_status" />
        {need && (
          <span data-testid="card_needs_you" className="board-needs-you">
            {need === "confirm" ? "Confirm it's done" : need === "permission" ? "Permission pending" : "Question for you"}
          </span>
        )}
        <PipelineStrip
          card={card}
          sessions={sessions}
          onOpenBuild={() => {
            if (card.ownerSessionId) navigate(`/session/${card.ownerSessionId}`);
          }}
          onOpenDetail={() => navigate(`/card/${card.id}`)}
        />
        <GateSummaryLine card={card} />
      </KitCard>
    </li>
  );
}

function toneOf(status: Card["status"]): "neutral" | "ok" | "info" | "warn" | "err" {
  switch (status) {
    case "done":
      return "ok";
    case "verified":
      return "info";
    case "review":
      return "warn";
    case "blocked":
      return "err";
    default:
      return "neutral";
  }
}

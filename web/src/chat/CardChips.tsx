// Texto con chips de tarjeta (chat.md estados 5–9): `card:<id>` o 8 hex suelto
// que casa con una sola tarjeta → chip `card_link_<8>` que abre `/card/:id`.
// Sin proyecto o sin coincidencia inequívoca sale texto normal.
import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";
import { scanCardLinks, cardStatusTone, type CardRef } from "./chatModel.ts";

function shortTitle(title: string): string {
  return title.length > 40 ? `${title.slice(0, 37)}…` : title;
}

export function RichText({ text, cards }: { text: string; cards: CardRef[] }): ReactElement {
  const parts = scanCardLinks(text, cards);
  const nodes: ReactNode[] = [];
  parts.forEach((p, i) => {
    if (p.kind === "text") {
      nodes.push(<span key={i}>{p.text}</span>);
      return;
    }
    nodes.push(
      <Link
        key={i}
        data-testid={`card_link_${p.short}`}
        data-component="CardChip"
        data-tone={cardStatusTone(p.card.status)}
        aria-label={`Abrir tarjeta: ${p.card.title}`}
        className={`kit-chip kit-chip--${cardStatusTone(p.card.status)} chat-cardlink${p.card.archived ? " chat-cardlink--archived" : ""}`}
        to={`/card/${p.card.id}`}
      >
        {shortTitle(p.card.title)}
        {p.card.archived && (
          <span data-testid="card_link_archived" className="chat-cardlink__archived">
            Archivada
          </span>
        )}
      </Link>,
    );
  });
  return <>{nodes}</>;
}

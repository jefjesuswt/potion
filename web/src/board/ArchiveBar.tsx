// Limpieza rápida (pipeline.md 55, archivo-de-tarjetas.md 11-13): archivar
// terminadas (las verified se confirman dentro del lote), bloqueadas
// pendientes del cambio de hub, deshacer de 10 s y vista Archived.
import { type ReactElement } from "react";
import { Link } from "react-router-dom";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { archiveDoneCount } from "./pipeline.ts";
import { ago, statusTone } from "./loop.ts";
import { Chip } from "../kit/Chip.tsx";
import { STATUS_LABEL, type Card } from "./types.ts";
import "./board.css";

export async function archiveMany(
  hub: ReturnType<typeof useHub>,
  ids: string[],
  cards: Card[],
  applyEvent: (t: string, p: unknown) => void,
  setUndo: (ids: string[] | null) => void,
  setNotice: (s: string | null) => void,
  setConfirm: (c: null) => void,
  setSelected: (s: string[]) => void,
): Promise<void> {
  const done: string[] = [];
  for (const id of ids) {
    try {
      // S3/S5: las verified se confirman (Mark done) dentro del mismo lote antes de archivar.
      if (cards.find((c) => c.id === id)?.status === "verified") {
        const confirmed = await hub.request<Card>("card.move", { cardId: id, to: "done" });
        applyEvent("board.changed", confirmed);
      }
      const c = await hub.request<Card>("card.archive", { cardId: id });
      applyEvent("board.changed", c);
      done.push(id);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  setConfirm(null);
  setSelected([]);
  setUndo(done);
}

export async function unarchiveMany(
  hub: ReturnType<typeof useHub>,
  ids: string[],
  applyEvent: (t: string, p: unknown) => void,
  setUndo: (ids: string[] | null) => void,
): Promise<void> {
  for (const id of ids) {
    try {
      const c = await hub.request<Card>("card.unarchive", { cardId: id });
      applyEvent("board.changed", c);
    } catch {
      /* ya avisó el archivado */
    }
  }
  setUndo(null);
}

export function ArchiveBar({
  cards,
  selected,
  onConfirm,
  onBlocked,
}: {
  cards: Card[];
  selected: string[];
  onConfirm: (ids: string[], skipped: string[]) => void;
  onBlocked: () => void;
}): ReactElement {
  const { archivable } = archiveDoneCount(cards);
  const ids = selected.length > 0 ? selected : archivable.map((c) => c.id);
  return (
    <div className="board-archive-bar board-pad">
      <Button
        variant="secondary"
        data-testid="archive_done_btn"
        disabled={ids.length === 0}
        onClick={() => {
          const all = archiveDoneCount(cards.filter((c) => ids.includes(c.id)));
          onConfirm(all.archivable.map((c) => c.id), all.skipped.map((s) => s.card.id));
        }}
      >
        Archive finished cards
      </Button>
      <Button variant="ghost" data-testid="archive_blocked_btn" onClick={onBlocked}>
        Archive blocked…
      </Button>
    </div>
  );
}

/** Vista Archived (estado 5): tarjetas como las del tablero, título en 2 líneas, estado final y fecha de archivo. */
export function ArchivedList({ cards, now = Date.now() }: { cards: Card[]; now?: number }): ReactElement {
  if (cards.length === 0)
    return <EmptyState title="No archived cards" text="Finished cards leave the board after 7 days, or when you archive them." testid="archived_empty" />;
  const archivedAt = (c: Card): number => c.archivedAt ?? c.updatedAt;
  return (
    <ul className="board-list board-archived">
      {[...cards].sort((a, b) => archivedAt(b) - archivedAt(a)).map((c) => {
        const short = c.id.slice(0, 8);
        const from = c.archivedFrom ?? "done";
        const discarded = from !== "done";
        return (
          <li key={c.id} data-testid={`archived_card_${short}`}>
            <Link to={`/card/${c.id}`} className="board-tile board-archived__card">
              <span className="board-tile__head">
                <span className="board-tile__name board-archived__title">{c.title}</span>
                {discarded ? (
                  <Chip text="Discarded" tone="neutral" size="small" testid={`archived_discarded_${short}`} />
                ) : (
                  <Chip text={STATUS_LABEL[from]} tone={statusTone(from)} size="small" testid={`archived_status_${short}`} />
                )}
              </span>
              <span className="board-muted" data-testid={`archived_date_${short}`}>
                {discarded ? `${STATUS_LABEL[from]} · ` : ""}Archived {ago(archivedAt(c), now)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

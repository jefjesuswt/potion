// Detalle de tarjeta (CardDetail.kt + pipeline.md 8 + gates + archivo +
// steer), a pantalla completa: atrás redondo, «id · carpeta» y estado; título,
// asignados, cuerpo, gates, arena, feedback loop, feature map, evidencia,
// acciones, revisión del agente, «Message the worker», comentarios y abajo la
// acción principal (Mark done / Archive / Unarchive). También se abre desde un
// enlace card: por la ruta /card/:id (chat.md 10).
import { useEffect, useState, type ReactElement } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Chip } from "../kit/Chip.tsx";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { displayEnv } from "../sessions/types.ts";
import { useBoard } from "../state/board.ts";
import { ArenaView } from "./ArenaView.tsx";
import { Assignees } from "./Assignees.tsx";
import { CardActions } from "./CardActions.tsx";
import { CardNotes } from "./CardNotes.tsx";
import { FeatureMapCard, FeedbackLoopCard } from "./CardSections.tsx";
import { EvidenceSection } from "./Evidence.tsx";
import { GateHistory, GateRunCard } from "./Gates.tsx";
import { statusTone } from "./loop.ts";
import { canMarkDone, steerTarget } from "./pipeline.ts";
import { SteerCard } from "./SteerCard.tsx";
import { STATUS_LABEL, type Card } from "./types.ts";
import "./board.css";

export function CardDetail(): ReactElement {
  const { id } = useParams();
  const hub = useHub();
  const navigate = useNavigate();
  const { cards, archived, sessions, personas, loaded, load, applyEvent } = useBoard();
  const [notice, setNotice] = useState<string | null>(null);
  const [archiving, setArchiving] = useState(false);
  const [archiveReason, setArchiveReason] = useState("");

  useEffect(() => {
    if (!loaded) void load(hub);
  }, [hub, loaded, load]);

  const card = cards.find((c) => c.id === id) ?? archived.find((c) => c.id === id);
  const header = (c?: Card) => (
    <div className="board-detail__top" data-testid="card_header">
      <IconButton label="Back" size={44} fill="surface" testid="screen_back" onClick={() => navigate("/board")}>
        <Icon name="back" size={18} />
      </IconButton>
      {c && (
        <>
          <span className="board-detail__where">
            {c.id.slice(0, 8)} · {displayEnv(c.environment ?? c.projectDir)}
          </span>
          <Chip text={STATUS_LABEL[c.status] ?? c.status} tone={statusTone(c.status)} testid="card_status" />
        </>
      )}
    </div>
  );
  if (!loaded)
    return (
      <main data-testid="card_detail" className="board-detail">
        {header()}
        <div className="board-loading"><Spinner /></div>
      </main>
    );
  if (!card)
    return (
      <main data-testid="card_detail" className="board-detail">
        {header()}
        <EmptyState title="Card not found" text="It may have been deleted, or it belongs to another hub." testid="card_not_found" />
      </main>
    );

  const now = Date.now();
  const target = steerTarget(card, sessions);
  const isArchived = card.archivedAt != null;
  const workerName = target ? (personas.find((p) => p.id === target.personaId)?.name ?? "worker") : "";

  async function act<T>(req: Promise<T>, ok?: (c: T) => void): Promise<void> {
    setNotice(null);
    try {
      const c = await req;
      if (ok) ok(c as T);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  }
  const moved = (c: Card) => applyEvent("board.changed", c);
  const archive = (reason?: string) =>
    void act(hub.request<Card>("card.archive", { cardId: card.id, ...(reason ? { reason } : {}) }), moved);

  return (
    <main data-testid="card_detail" className="board-detail">
      {header(card)}
      <div className="board-detail__body">
        <h1 className="board-detail__title">{card.title}</h1>
        <Assignees ids={card.assignees} personas={personas} />
        {isArchived && <Chip text={card.archivedFrom && card.archivedFrom !== "done" ? "Discarded" : "Archived"} size="small" testid="card_archived_mark" />}
        {card.archiveReason && <p className="board-muted">{card.archiveReason}</p>}
        {card.blockedReason && <p data-testid="blocked_reason" className="board-warn-text">{card.blockedReason}</p>}
        {card.body.trim() && <p className="board-detail__text">{card.body}</p>}
        {notice && <p role="alert" className="board-error">{notice}</p>}
        {!isArchived && <GateRunCard card={card} onChanged={moved} />}
        <GateHistory card={card} now={now} />
        <ArenaView card={card} />
        <FeedbackLoopCard card={card} personas={personas} />
        <FeatureMapCard card={card} />
        <EvidenceSection card={card} />
        {!isArchived && <CardActions card={card} personas={personas} act={act} moved={moved} />}
        <CardNotes card={card} personas={personas} onChanged={moved} now={now} />
        {target && <SteerCard key={card.id} target={target} workerName={workerName} />}
      </div>
      <BottomActions
        card={card}
        onMarkDone={() => void act(hub.request<Card>("card.move", { cardId: card.id, to: "done" }), moved)}
        onArchive={() => (card.status === "done" ? archive() : setArchiving(true))}
        onUnarchive={() => void act(hub.request<Card>("card.unarchive", { cardId: card.id }), moved)}
      />
      {archiving && (
        <Sheet title="Discard card" onDismiss={() => setArchiving(false)} testid="archive_sheet">
          <div className="board-form">
            <p className="board-muted">It leaves the board and goes to Archived. You can bring it back later.</p>
            <input
              data-testid="archive_reason_field"
              className="kit-input board-form__field"
              placeholder="Reason (optional)"
              aria-label="Reason"
              value={archiveReason}
              onChange={(e) => setArchiveReason(e.target.value)}
            />
            <Button
              variant="primary"
              data-testid="archive_go"
              onClick={() => {
                setArchiving(false);
                archive(archiveReason.trim() || undefined);
              }}
            >
              Archive
            </Button>
          </div>
        </Sheet>
      )}
    </main>
  );
}

/** Acción principal abajo, a todo lo ancho (BottomAction de Compose). */
function BottomActions({ card, onMarkDone, onArchive, onUnarchive }: { card: Card; onMarkDone: () => void; onArchive: () => void; onUnarchive: () => void }): ReactElement | null {
  const archived = card.archivedAt != null;
  const markDone = !archived && canMarkDone(card);
  const canArchive = !archived && (card.status === "done" || card.status === "backlog");
  if (!markDone && !canArchive && !archived) return null;
  return (
    <div className="board-bottom">
      {markDone && (
        <Button variant="primary" data-testid="mark_done_btn" className="board-bottom__btn" onClick={onMarkDone}>
          Mark done
        </Button>
      )}
      {canArchive && (
        <Button variant={markDone ? "secondary" : "primary"} data-testid="archive_btn" className="board-bottom__btn" onClick={onArchive}>
          Archive
        </Button>
      )}
      {archived && (
        <Button variant="primary" data-testid="unarchive_btn" className="board-bottom__btn" onClick={onUnarchive}>
          Unarchive
        </Button>
      )}
    </div>
  );
}

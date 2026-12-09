// Tablero (pipeline.md 55 + archivo-de-tarjetas.md): pestañas live/backlog/
// closed/archived, tiles con tira, limpieza rápida con confirm + deshacer,
// selección múltiple. Las acciones humanas del detalle viven en CardDetail.
import { useEffect, useMemo, useState, type ReactElement } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Card as KitCard, Chip } from "../kit/index.ts";
import { EmptyState } from "../kit/EmptyState.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { Toast } from "../kit/Toast.tsx";
import { useBoard } from "../state/board.ts";
import { GateSummaryLine } from "./Gates.tsx";
import { PipelineStrip } from "./PipelineStrip.tsx";
import { archiveDoneCount, needsYou, tabOf, type BoardTab } from "./pipeline.ts";
import type { Card } from "./types.ts";
import "./board.css";

const TABS: Array<{ id: string; label: string; testid?: string }> = [
  { id: "live", label: "Live", testid: "board_tab_live" },
  { id: "backlog", label: "Backlog", testid: "board_tab_backlog" },
  { id: "closed", label: "Closed", testid: "board_tab_closed" },
  { id: "archived", label: "Archived", testid: "board_tab_archived" },
];

export function Board(): ReactElement {
  const hub = useHub();
  const { cards, archived, sessions, loaded, error, load, applyEvent } = useBoard();
  const [tab, setTab] = useState<BoardTab | "archived">("live");
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ ids: string[]; skipped: string[] } | null>(null);
  const [undo, setUndo] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockedNa, setBlockedNa] = useState(false);

  useEffect(() => {
    void load(hub);
  }, [hub, load]);

  const byTab = useMemo(() => {
    const live: Card[] = [];
    const backlog: Card[] = [];
    const closed: Card[] = [];
    for (const c of cards) {
      const t = tabOf(c, needsYou(c, sessions));
      if (t === "live") live.push(c);
      else if (t === "backlog") backlog.push(c);
      else closed.push(c);
      // La verified que espera tu «Confirm it's done» sale en live y en closed (pipeline.md S1).
      if (c.status === "verified" && t === "closed" && needsYou(c, sessions) === "confirm") live.push(c);
    }
    return { live, backlog, closed };
  }, [cards, sessions]);

  if (!loaded) return <main data-testid="board"><p>Cargando tablero…</p></main>;

  return (
    <main data-testid="board" className="board">
      <h1>Board</h1>
      {error && <p role="alert">{error}</p>}
      <Tabs tabs={TABS} selected={tab} onSelect={(id) => setTab(id as BoardTab)} />
      {notice && <p role="status">{notice}</p>}
      {tab === "archived" ? (
        <ArchivedList cards={archived} />
      ) : (
        <>
          <CardList cards={byTab[tab as BoardTab]} sessions={sessions} selected={selected} onSelect={setSelected} />
          {tab === "closed" && (
            <ArchiveBar
              cards={byTab.closed}
              selected={selected}
              onConfirm={(ids, skipped) => setConfirm({ ids, skipped })}
              onBlocked={() => setBlockedNa(true)}
            />
          )}
          {blockedNa && (
            <p data-testid="archive_blocked_na" role="note">
              Archivar bloqueadas necesita el cambio de hub (ver notas)
            </p>
          )}
        </>
      )}
      {confirm && (
        <Sheet title="Archivar" onDismiss={() => setConfirm(null)} testid="archive_confirm">
          <p>¿Archivar {confirm.ids.length} terminadas?</p>
          {confirm.skipped.length > 0 && (
            <p data-testid="archive_skipped">
              {confirm.skipped.length} no se pudieron archivar: necesitan revisión PASS
            </p>
          )}
          <Button
            variant="primary"
            data-testid="archive_go"
            onClick={() => void archiveMany(hub, confirm.ids, applyEvent, setUndo, setNotice, setConfirm, setSelected)}
          >
            Archivar
          </Button>
        </Sheet>
      )}
      {undo && undo.length > 0 && (
        <Toast
          text={`${undo.length} archivadas`}
          testid="archive_undo"
          undoLabel="Deshacer"
          onUndo={() => void unarchiveMany(hub, undo, applyEvent, setUndo)}
          onDismiss={() => setUndo(null)}
        />
      )}
    </main>
  );
}

async function archiveMany(
  hub: ReturnType<typeof useHub>,
  ids: string[],
  applyEvent: (t: string, p: unknown) => void,
  setUndo: (ids: string[] | null) => void,
  setNotice: (s: string | null) => void,
  setConfirm: (c: null) => void,
  setSelected: (s: string[]) => void,
): Promise<void> {
  const done: string[] = [];
  for (const id of ids) {
    try {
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
  setTimeout(() => setUndo(null), 10000);
}

async function unarchiveMany(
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

function CardList({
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
  if (cards.length === 0) return <EmptyState title="Nada aquí" text="No hay tarjetas en esta vista." testid="board_empty" />;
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
            aria-label={`Seleccionar ${card.title}`}
            checked={checked}
            onChange={() => onSelect(checked ? selected.filter((s) => s !== card.id) : [...selected, card.id])}
          />
        )}
        <Link data-testid={`card_open_${card.id.slice(0, 8)}`} to={`/card/${card.id}`}>
          {card.title}
        </Link>{" "}
        <Chip text={card.status} tone={toneOf(card.status)} size="small" testid="card_status" />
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

function ArchiveBar({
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
    <div className="board-archive-bar">
      <Button
        variant="secondary"
        data-testid="archive_done_btn"
        disabled={ids.length === 0}
        onClick={() => {
          const all = archiveDoneCount(cards.filter((c) => ids.includes(c.id)));
          onConfirm(all.archivable.map((c) => c.id), all.skipped.map((s) => s.card.id));
        }}
      >
        Archivar terminadas
      </Button>
      <Button variant="ghost" data-testid="archive_blocked_btn" onClick={onBlocked}>
        Archivar bloqueadas…
      </Button>
    </div>
  );
}

function ArchivedList({ cards }: { cards: Card[] }): ReactElement {
  if (cards.length === 0)
    return <EmptyState title="No archived cards" text="Nada archivado." testid="archived_empty" />;
  return (
    <ul className="board-list">
      {cards.map((c) => (
        <li key={c.id} data-testid={`archived_card_${c.id.slice(0, 8)}`}>
          <Link to={`/card/${c.id}`}>{c.title}</Link>{" "}
          {c.archivedFrom && c.archivedFrom !== "done" && (
            <span data-testid={`archived_discarded_${c.id.slice(0, 8)}`}>Descartada</span>
          )}
        </li>
      ))}
    </ul>
  );
}

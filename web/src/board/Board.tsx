// Tablero (pipeline.md 55 + archivo-de-tarjetas.md): pestañas en móvil,
// chips en escritorio, tiles con tira, limpieza rápida con confirm +
// deshacer, selección múltiple. El detalle vive en CardDetail.
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Tabs } from "../kit/Tabs.tsx";
import { Toast } from "../kit/Toast.tsx";
import { useBoard } from "../state/board.ts";
import { ArchiveBar, ArchivedList, archiveMany, unarchiveMany } from "./ArchiveBar.tsx";
import { CardList } from "./Tiles.tsx";
import { needsYou, tabOf, type BoardTab } from "./pipeline.ts";
import type { Card } from "./types.ts";
import "./board.css";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";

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
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockedNa, setBlockedNa] = useState(false);

  // El deshacer dura 10 s por lote: un lote nuevo reinicia el aviso en vez
  // de que el temporizador del anterior lo corte antes de tiempo.
  const showUndo = (ids: string[] | null) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = null;
    setUndo(ids);
    if (ids && ids.length > 0) {
      undoTimer.current = setTimeout(() => {
        undoTimer.current = null;
        setUndo(null);
      }, 10000);
    }
  };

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

  if (!loaded) return <main data-testid="board"><p>Loading…</p></main>;

  return (
    <main data-testid="board" className="board">
      <ScreenHeader title="Board" back="/" backPhoneOnly />
      {error && <p role="alert">{error}</p>}
      <div className="board-tabs">
        <Tabs tabs={TABS} selected={tab} onSelect={(id) => setTab(id as BoardTab)} />
      </div>
      <div className="board-chips" role="navigation" aria-label="Board views">
        {(["live", "backlog", "closed", "archived"] as const).map((t) => (
          <button
            key={t}
            type="button"
            data-testid={`board_chip_${t}`}
            data-selected={tab === t}
            aria-pressed={tab === t}
            className={tab === t ? "board-chip board-chip--selected" : "board-chip"}
            onClick={() => setTab(t)}
          >
            {t === "live" ? "Live" : t === "backlog" ? "Backlog" : t === "closed" ? "Closed" : "Archived"}
          </button>
        ))}
      </div>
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
              Archiving blocked cards needs the hub change (see notes)
            </p>
          )}
        </>
      )}
      {confirm && (
        <Sheet title="Archive" onDismiss={() => setConfirm(null)} testid="archive_confirm">
          <p>Archive {confirm.ids.length} finished cards?</p>
          {confirm.skipped.length > 0 && (
            <p data-testid="archive_skipped">
              {confirm.skipped.length} couldn't be archived: they need a PASS review
            </p>
          )}
          <Button
            variant="primary"
            data-testid="archive_go"
            onClick={() => void archiveMany(hub, confirm.ids, cards, applyEvent, showUndo, setNotice, setConfirm, setSelected)}
          >
            Archive
          </Button>
        </Sheet>
      )}
      {undo && undo.length > 0 && (
        <Toast
          text={`${undo.length} archived`}
          testid="archive_undo"
          undoLabel="Undo"
          onUndo={() => void unarchiveMany(hub, undo, applyEvent, showUndo)}
          onDismiss={() => showUndo(null)}
        />
      )}
    </main>
  );
}

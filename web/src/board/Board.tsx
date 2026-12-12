// Tablero (BoardScreen.kt + pipeline.md 55 + archivo-de-tarjetas.md): cabecera
// con environment y «+», vistas Live/Backlog/Closed/Archived (pestañas en el
// móvil, chips en escritorio), chips de estado con su cuenta, tiles, limpieza
// rápida con confirm + deshacer y selección múltiple. El detalle vive en CardDetail.
import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { useHub } from "../client/context.tsx";
import { Button } from "../kit/Button.tsx";
import { Icon } from "../kit/Icon.tsx";
import { IconButton } from "../kit/IconButton.tsx";
import { ScreenHeader } from "../kit/ScreenHeader.tsx";
import { SegmentChip } from "../kit/SegmentChip.tsx";
import { Sheet } from "../kit/Sheet.tsx";
import { Spinner } from "../kit/Spinner.tsx";
import { Toast } from "../kit/Toast.tsx";
import { EnvSelector } from "../sessions/EnvSelector.tsx";
import { ENV_ALL, ENV_NONE, matchesEnv, useEnvironment } from "../sessions/environment.ts";
import { useBoard } from "../state/board.ts";
import { ArchiveBar, ArchivedList, archiveMany, unarchiveMany } from "./ArchiveBar.tsx";
import { NewCardSheet } from "./NewCardSheet.tsx";
import { CardList } from "./Tiles.tsx";
import { statusChips } from "./loop.ts";
import { needsYou, tabOf, type BoardTab } from "./pipeline.ts";
import type { Card, CardStatus } from "./types.ts";
import "./board.css";

type View = BoardTab | "archived";
const VIEWS: Array<{ id: View; label: string }> = [
  { id: "live", label: "Live" },
  { id: "backlog", label: "Backlog" },
  { id: "closed", label: "Closed" },
  { id: "archived", label: "Archived" },
];

const envOf = (c: Card): string => c.environment ?? c.projectDir;

export function Board(): ReactElement {
  const hub = useHub();
  const { cards, archived, sessions, personas, loaded, error, load, applyEvent } = useBoard();
  const { choice } = useEnvironment();
  const [view, setView] = useState<View>("live");
  const [status, setStatus] = useState<CardStatus | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ ids: string[]; skipped: string[] } | null>(null);
  const [undo, setUndo] = useState<string[] | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockedNa, setBlockedNa] = useState(false);
  const [creating, setCreating] = useState(false);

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

  const envs = useMemo(() => {
    const all = [...cards, ...archived].map((c) => ({ env: envOf(c) as string | null, updatedAt: c.updatedAt }));
    for (const s of sessions) all.push({ env: s.projectDir || null, updatedAt: s.updatedAt });
    return all;
  }, [cards, archived, sessions]);

  const byView = useMemo(() => {
    const inEnv = (c: Card) => matchesEnv(envOf(c), choice);
    const live: Card[] = [];
    const backlog: Card[] = [];
    const closed: Card[] = [];
    for (const c of cards.filter(inEnv)) {
      const need = needsYou(c, sessions);
      const t = tabOf(c, need);
      if (t === "live") live.push(c);
      else if (t === "backlog") backlog.push(c);
      else closed.push(c);
      // La verified que espera tu «Confirm it's done» sale en live y en closed (pipeline.md S1).
      if (c.status === "verified" && t === "closed" && need === "confirm") live.push(c);
    }
    const recent = (a: Card, b: Card) => b.updatedAt - a.updatedAt;
    return { live: live.sort(recent), backlog: backlog.sort(recent), closed: closed.sort(recent), archived: archived.filter(inEnv) };
  }, [cards, archived, sessions, choice]);

  const pick = (v: View) => {
    setView(v);
    setStatus(null);
  };
  const inView = view === "archived" ? [] : byView[view];
  const chips = statusChips(inView);
  const shown = status ? inView.filter((c) => c.status === status) : inView;
  const knownEnvs = [...new Set(envs.map((e) => e.env).filter((e): e is string => !!e))];

  return (
    <main data-testid="board" className="board">
      <ScreenHeader
        title="Board"
        back="/"
        backPhoneOnly
        actions={
          <>
            <EnvSelector envs={envs} />
            <IconButton label="New card" size={44} fill="surface" testid="board_new" onClick={() => setCreating(true)}>
              <Icon name="plus" size={20} />
            </IconButton>
          </>
        }
      />
      <div className="board-filters">
        <div className="board-row board-tabs" role="tablist" aria-label="Board views">
          {VIEWS.map((v) => (
            <SegmentChip key={v.id} text={v.label} role="tab" selected={view === v.id} testid={`board_tab_${v.id}`} onClick={() => pick(v.id)} />
          ))}
        </div>
        <div className="board-row board-chips" role="navigation" aria-label="Board views">
          {VIEWS.map((v) => (
            <SegmentChip key={v.id} text={v.label} role="button" selected={view === v.id} testid={`board_chip_${v.id}`} onClick={() => pick(v.id)} />
          ))}
        </div>
        {view !== "archived" && inView.length > 0 && (
          <div className="board-row" aria-label="Filter by status">
            {chips.map((c) => (
              <SegmentChip
                key={c.status ?? "all"}
                text={`${c.label} ${c.count}`}
                selected={status === c.status}
                testid={`board_status_${c.status ?? "all"}`}
                onClick={() => setStatus(c.status)}
              />
            ))}
          </div>
        )}
      </div>
      {!loaded && (
        <div className="board-loading">
          <Spinner />
        </div>
      )}
      {error && <p role="alert" className="board-error board-pad">Could not load the board. {error}</p>}
      {notice && <p role="status" className="board-muted board-pad">{notice}</p>}
      {loaded && view === "archived" && <ArchivedList cards={byView.archived} />}
      {loaded && view !== "archived" && (
        <>
          <CardList cards={shown} sessions={sessions} personas={personas} selected={selected} onSelect={setSelected} selectable={view === "closed"} />
          {view === "closed" && (
            <ArchiveBar cards={byView.closed} selected={selected} onConfirm={(ids, skipped) => setConfirm({ ids, skipped })} onBlocked={() => setBlockedNa(true)} />
          )}
          {view === "closed" && blockedNa && (
            <p data-testid="archive_blocked_na" role="note" className="board-muted board-pad">
              Archiving blocked cards needs the hub change (see notes)
            </p>
          )}
        </>
      )}
      {confirm && (
        <Sheet title="Archive" onDismiss={() => setConfirm(null)} testid="archive_confirm">
          <div className="board-form">
            <p>Archive {confirm.ids.length} finished cards?</p>
            {confirm.skipped.length > 0 && (
              <p data-testid="archive_skipped" className="board-muted">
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
          </div>
        </Sheet>
      )}
      {creating && (
        <NewCardSheet
          envs={knownEnvs}
          initialEnv={choice !== ENV_ALL && choice !== ENV_NONE ? choice : null}
          onDismiss={() => setCreating(false)}
          onCreated={(c) => {
            applyEvent("board.changed", c);
            setCreating(false);
            pick("backlog");
          }}
        />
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
